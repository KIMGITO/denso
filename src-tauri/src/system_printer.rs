//! Receipt printers installed on the computer (USB, or shared on the network), for the desktop
//! app. The receipt goes to the printer's queue as raw ESC/POS bytes, untouched by any driver:
//! on Windows through the print spooler with the "RAW" data type, on Linux and macOS through
//! CUPS (`lp -o raw`). A queue that takes the whole job counts as printed; the printer's own
//! state (paper, cover) is not visible from here.

#[derive(serde::Serialize)]
pub struct SystemPrinter {
  name: String,
}

#[derive(serde::Serialize)]
pub struct SystemList {
  list: Vec<SystemPrinter>,
}

#[cfg(windows)]
mod imp {
  use std::ffi::OsStr;
  use std::os::windows::ffi::OsStrExt;
  use windows_sys::Win32::Foundation::{GetLastError, HANDLE};
  use windows_sys::Win32::Graphics::Printing::{
    ClosePrinter, EndDocPrinter, EndPagePrinter, EnumPrintersW, OpenPrinterW, StartDocPrinterW, StartPagePrinter, WritePrinter, DOC_INFO_1W,
    PRINTER_ENUM_CONNECTIONS, PRINTER_ENUM_LOCAL, PRINTER_INFO_4W,
  };

  fn wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
  }

  /// Reads a NUL-terminated UTF-16 string the spooler returned.
  unsafe fn from_wide(p: *const u16) -> String {
    if p.is_null() {
      return String::new();
    }
    let len = (0..).take_while(|&i| *p.add(i) != 0).count();
    String::from_utf16_lossy(std::slice::from_raw_parts(p, len))
  }

  pub fn list() -> Result<Vec<String>, String> {
    let flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
    let mut needed: u32 = 0;
    let mut count: u32 = 0;
    unsafe {
      // First call asks how much room the list needs.
      EnumPrintersW(flags, std::ptr::null(), 4, std::ptr::null_mut(), 0, &mut needed, &mut count);
      if needed == 0 {
        return Ok(Vec::new());
      }
      let mut buf = vec![0u8; needed as usize];
      if EnumPrintersW(flags, std::ptr::null(), 4, buf.as_mut_ptr(), needed, &mut needed, &mut count) == 0 {
        return Err(format!("Windows could not list the printers (error {}).", GetLastError()));
      }
      let infos = std::slice::from_raw_parts(buf.as_ptr() as *const PRINTER_INFO_4W, count as usize);
      Ok(infos.iter().map(|i| from_wide(i.pPrinterName)).filter(|n| !n.is_empty()).collect())
    }
  }

  /// Closes the printer however the job ends.
  struct Open(HANDLE);
  impl Drop for Open {
    fn drop(&mut self) {
      unsafe {
        ClosePrinter(self.0);
      }
    }
  }

  pub fn send(name: &str, data: &[u8]) -> Result<(), String> {
    let printer = wide(name);
    let doc_name = wide("Receipt");
    let raw = wide("RAW");
    unsafe {
      let mut handle: HANDLE = std::ptr::null_mut();
      if OpenPrinterW(printer.as_ptr(), &mut handle, std::ptr::null()) == 0 {
        return Err(format!("Could not open the printer \"{}\". Is it still installed?", name));
      }
      let open = Open(handle);
      let doc = DOC_INFO_1W { pDocName: doc_name.as_ptr() as *mut u16, pOutputFile: std::ptr::null_mut(), pDatatype: raw.as_ptr() as *mut u16 };
      if StartDocPrinterW(open.0, 1, &doc as *const DOC_INFO_1W) == 0 {
        return Err(format!("The printer \"{}\" refused the job (error {}).", name, GetLastError()));
      }
      StartPagePrinter(open.0);
      let mut written: u32 = 0;
      let ok = WritePrinter(open.0, data.as_ptr() as *const _, data.len() as u32, &mut written) != 0;
      EndPagePrinter(open.0);
      EndDocPrinter(open.0);
      if !ok || written as usize != data.len() {
        return Err(format!("The printer \"{}\" stopped taking the receipt part-way.", name));
      }
      Ok(())
    }
  }
}

#[cfg(not(windows))]
mod imp {
  use std::io::Write;
  use std::process::{Command, Stdio};

  /// Queue names from CUPS: `lpstat -e` prints one per line.
  pub fn list() -> Result<Vec<String>, String> {
    let out = match Command::new("lpstat").arg("-e").output() {
      Ok(out) => out,
      // No CUPS tools: nothing installed to print to.
      Err(_) => return Ok(Vec::new()),
    };
    Ok(String::from_utf8_lossy(&out.stdout).lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect())
  }

  pub fn send(name: &str, data: &[u8]) -> Result<(), String> {
    let mut child = Command::new("lp")
      .args(["-d", name, "-o", "raw", "-t", "Receipt", "-"])
      .stdin(Stdio::piped())
      .stdout(Stdio::null())
      .stderr(Stdio::piped())
      .spawn()
      .map_err(|_| "This computer has no print system (CUPS) to send the receipt to.".to_string())?;
    child
      .stdin
      .take()
      .ok_or("Could not send the receipt to the print queue.")?
      .write_all(data)
      .map_err(|_| "Could not send the receipt to the print queue.".to_string())?;
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if out.status.success() {
      Ok(())
    } else {
      let why = String::from_utf8_lossy(&out.stderr).trim().to_string();
      Err(if why.is_empty() { format!("The printer \"{}\" refused the job.", name) } else { why })
    }
  }
}

#[tauri::command]
pub async fn printer_list_system() -> Result<SystemList, String> {
  tauri::async_runtime::spawn_blocking(|| imp::list().map(|names| SystemList { list: names.into_iter().map(|name| SystemPrinter { name }).collect() }))
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn printer_send_system(name: String, data: Vec<u8>) -> Result<(), String> {
  if name.trim().is_empty() {
    return Err("Choose a printer.".into());
  }
  if data.is_empty() {
    return Err("Nothing to print.".into());
  }
  tauri::async_runtime::spawn_blocking(move || imp::send(&name, &data)).await.map_err(|e| e.to_string())?
}
