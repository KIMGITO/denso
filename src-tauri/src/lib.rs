mod bg_removal;
mod google_loopback;
mod system_printer;

/// A plain file name in the Downloads folder: no folders, no hidden files, nothing a shell reads.
fn is_plain_name(name: &str) -> bool {
  !name.is_empty()
    && name.len() <= 120
    && !name.starts_with('.')
    && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
}

/// The first of "a.pdf", "a-1.pdf", "a-2.pdf"... that isn't there yet, so a person's own file is
/// never written over.
fn create_new(dir: &std::path::Path, name: &str) -> std::io::Result<(std::path::PathBuf, std::fs::File)> {
  let (stem, ext) = match name.rfind('.') {
    Some(dot) => name.split_at(dot),
    None => (name, ""),
  };
  let mut path = dir.join(name);
  let mut n = 0;
  loop {
    match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
      Ok(file) => return Ok((path, file)),
      Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
        n += 1;
        path = dir.join(format!("{stem}-{n}{ext}"));
      }
      Err(e) => return Err(e),
    }
  }
}

/// Writes a picture or document the app made into the user's Downloads folder and returns
/// the full path. Only a plain file name (x-file-name) is accepted, so nothing can be written
/// elsewhere. The bytes come as the raw request body.
#[tauri::command]
async fn save_download(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
  use std::io::Write;
  use tauri::Manager;
  let name = request.headers().get("x-file-name").and_then(|v| v.to_str().ok()).unwrap_or("");
  if !is_plain_name(name) {
    return Err("That file name isn't allowed.".into());
  }
  let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
    return Err("The file was not received.".into());
  };
  let dir = app.path().download_dir().map_err(|e| e.to_string())?;
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  let (path, mut file) = create_new(&dir, name).map_err(|e| format!("Could not save the file: {e}"))?;
  if let Err(e) = file.write_all(bytes) {
    let _ = std::fs::remove_file(&path);
    return Err(format!("Could not save the file: {e}"));
  }
  Ok(path.to_string_lossy().into_owned())
}

/// Opens a file the app saved in Downloads, or shows it selected in its folder. Any script in the
/// window can call this, so only document and picture types open: never a program or a script.
#[tauri::command]
async fn show_download(app: tauri::AppHandle, file_name: String, in_folder: bool) -> Result<(), String> {
  use tauri::Manager;
  const OPENS: [&str; 10] = [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".xlsx", ".csv", ".txt", ".zip"];
  if !is_plain_name(&file_name) {
    return Err("That file can't be opened.".into());
  }
  let path = app.path().download_dir().map_err(|e| e.to_string())?.join(&file_name);
  if !path.is_file() {
    return Err("The file is no longer in Downloads.".into());
  }
  let lower = file_name.to_ascii_lowercase();
  if !in_folder && !OPENS.iter().any(|ext| lower.ends_with(ext)) {
    return Err("Open this kind of file from its folder.".into());
  }
  show_path(&path, in_folder).map_err(|e| e.to_string())
}

#[cfg(target_os = "windows")]
fn show_path(path: &std::path::Path, in_folder: bool) -> std::io::Result<()> {
  use std::os::windows::process::CommandExt;
  // Explorer wants /select,"path" as one piece, which .arg() would quote wrongly.
  let select = if in_folder { "/select," } else { "" };
  std::process::Command::new("explorer").raw_arg(format!("{select}\"{}\"", path.display())).spawn().map(|_| ())
}

#[cfg(target_os = "macos")]
fn show_path(path: &std::path::Path, in_folder: bool) -> std::io::Result<()> {
  let mut open = std::process::Command::new("open");
  if in_folder {
    open.arg("-R");
  }
  open.arg(path).spawn().map(|_| ())
}

#[cfg(target_os = "linux")]
fn show_path(path: &std::path::Path, in_folder: bool) -> std::io::Result<()> {
  if !in_folder {
    return std::process::Command::new("xdg-open").arg(path).spawn().map(|_| ());
  }
  // The file manager's own "show this file"; if it has none, open the folder.
  let shown = std::process::Command::new("dbus-send")
    .args([
      "--session",
      "--print-reply",
      "--dest=org.freedesktop.FileManager1",
      "/org/freedesktop/FileManager1",
      "org.freedesktop.FileManager1.ShowItems",
    ])
    .arg(format!("array:string:{}", file_uri(path)))
    .arg("string:")
    .output()
    .is_ok_and(|o| o.status.success());
  if shown {
    return Ok(());
  }
  std::process::Command::new("xdg-open").arg(path.parent().unwrap_or(path)).spawn().map(|_| ())
}

/// file:// link with everything but plain path characters escaped (dbus-send splits on commas).
#[cfg(target_os = "linux")]
fn file_uri(path: &std::path::Path) -> String {
  use std::os::unix::ffi::OsStrExt;
  path.as_os_str().as_bytes().iter().fold(String::from("file://"), |mut uri, &b| {
    if b.is_ascii_alphanumeric() || b"/-_.~".contains(&b) {
      uri.push(b as char);
    } else {
      uri.push_str(&format!("%{b:02X}"));
    }
    uri
  })
}

#[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
fn show_path(_path: &std::path::Path, _in_folder: bool) -> std::io::Result<()> {
  Err(std::io::ErrorKind::Unsupported.into())
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
  // Only plain links that the OS should hand to a browser, mail or phone app. Anything
  // else (file:, javascript:, smb:, custom schemes) is refused: this command can be
  // called by any script in the window.
  const ALLOWED: [&str; 6] = ["https://", "http://", "mailto:", "tel:", "whatsapp://", "sms:"];
  let lower = url.to_ascii_lowercase();
  if !ALLOWED.iter().any(|prefix| lower.starts_with(prefix)) {
    return Err("Only web, email and phone links can be opened.".into());
  }
  if url.chars().any(|c| c.is_control() || c.is_whitespace() || c == '"') {
    return Err("The link contains characters that aren't allowed.".into());
  }

  #[cfg(target_os = "windows")]
  {
    // Not `cmd /C start`: cmd treats & | ^ in the link as commands to run.
    // url.dll hands the link straight to its default app without a shell.
    std::process::Command::new("rundll32")
      .args(["url.dll,FileProtocolHandler", &url])
      .spawn()
      .map_err(|e| e.to_string())?;
  }
  #[cfg(target_os = "macos")]
  {
    std::process::Command::new("open")
      .arg(&url)
      .spawn()
      .map_err(|e| e.to_string())?;
  }
  #[cfg(target_os = "linux")]
  {
    std::process::Command::new("xdg-open")
      .arg(&url)
      .spawn()
      .map_err(|e| e.to_string())?;
  }
  Ok(())
}

/// Brings the Denso POS window to the front: a payment made in the browser has its result.
/// Some desktops only flash the taskbar icon instead.
#[tauri::command]
fn focus_window(window: tauri::Window) {
  let _ = window.unminimize();
  let _ = window.show();
  let _ = window.set_focus();
  let _ = window.request_user_attention(Some(tauri::UserAttentionType::Informational));
}

/// Raw ESC/POS printing to Wi-Fi / LAN receipt printers (TCP port 9100), using only std.
mod network_printer {
  use std::io::Write;
  use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream, UdpSocket};
  use std::time::Duration;

  #[derive(serde::Serialize)]
  pub struct FoundPrinter {
    host: String,
    port: u16,
  }

  #[derive(serde::Serialize)]
  pub struct ScanResult {
    list: Vec<FoundPrinter>,
    subnet: String,
  }

  fn socket_addr(host: &str, port: u16) -> Result<SocketAddr, String> {
    let ip: IpAddr = host.trim().parse().map_err(|_| format!("\"{}\" is not an IP address.", host.trim()))?;
    Ok(SocketAddr::new(ip, port))
  }

  fn port_open(addr: SocketAddr, timeout: Duration) -> bool {
    TcpStream::connect_timeout(&addr, timeout).is_ok()
  }

  /// The address this computer uses on the local network. Connecting a UDP socket sends nothing.
  fn local_ipv4() -> Option<Ipv4Addr> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("8.8.8.8:80").ok()?;
    match socket.local_addr().ok()?.ip() {
      IpAddr::V4(ip) if !ip.is_loopback() => Some(ip),
      _ => None,
    }
  }

  #[tauri::command]
  pub async fn printer_scan_network(port: Option<u16>, timeout_ms: Option<u64>) -> Result<ScanResult, String> {
    let port = port.unwrap_or(9100);
    let timeout = Duration::from_millis(timeout_ms.unwrap_or(400).clamp(150, 2000));
    tauri::async_runtime::spawn_blocking(move || {
      let own = local_ipv4().ok_or("This computer is not on a local network. Connect it to the printer's network and search again.")?;
      let [a, b, c, d] = own.octets();
      let hosts: Vec<u8> = (1..=254u8).filter(|h| *h != d).collect();
      let mut found = Vec::new();
      for chunk in hosts.chunks(64) {
        let handles: Vec<_> = chunk
          .iter()
          .map(|h| {
            let addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::new(a, b, c, *h)), port);
            std::thread::spawn(move || if port_open(addr, timeout) { Some(addr.ip().to_string()) } else { None })
          })
          .collect();
        for handle in handles {
          if let Ok(Some(host)) = handle.join() {
            found.push(FoundPrinter { host, port });
          }
        }
      }
      Ok(ScanResult { list: found, subnet: format!("{}.{}.{}.0/24", a, b, c) })
    })
    .await
    .map_err(|e| e.to_string())?
  }

  #[tauri::command]
  pub async fn printer_probe(host: String, port: Option<u16>, timeout_ms: Option<u64>) -> Result<bool, String> {
    let addr = socket_addr(&host, port.unwrap_or(9100))?;
    let timeout = Duration::from_millis(timeout_ms.unwrap_or(1500).clamp(150, 5000));
    tauri::async_runtime::spawn_blocking(move || Ok(port_open(addr, timeout)))
      .await
      .map_err(|e| e.to_string())?
  }

  #[tauri::command]
  pub async fn printer_send(host: String, port: Option<u16>, data: Vec<u8>) -> Result<(), String> {
    let addr = socket_addr(&host, port.unwrap_or(9100))?;
    tauri::async_runtime::spawn_blocking(move || {
      let unreachable = |_| format!("Could not reach the printer at {}. Check that it is on and on this network.", addr.ip());
      let mut stream = TcpStream::connect_timeout(&addr, Duration::from_secs(4)).map_err(unreachable)?;
      stream.set_write_timeout(Some(Duration::from_secs(10))).map_err(|e| e.to_string())?;
      stream.write_all(&data).map_err(|_| "The printer stopped responding while printing.".to_string())?;
      stream.flush().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_notification::init())
    .invoke_handler(tauri::generate_handler![
      open_url,
      focus_window,
      save_download,
      show_download,
      network_printer::printer_scan_network,
      network_printer::printer_probe,
      network_printer::printer_send,
      system_printer::printer_list_system,
      system_printer::printer_send_system,
      bg_removal::bg_model_ready,
      bg_removal::bg_save_model,
      bg_removal::bg_remove,
      google_loopback::google_loopback_start,
      google_loopback::google_loopback_wait,
      google_loopback::google_loopback_cancel
    ])
    .setup(|app| {
      // Updates come from GitHub Releases, signed with the key in TAURI_SIGNING_PRIVATE_KEY.
      #[cfg(desktop)]
      {
        app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
        app.handle().plugin(tauri_plugin_process::init())?;
      }
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn only_plain_names() {
    assert!(is_plain_name("receipt_SUB-1.pdf"));
    for bad in ["", ".bashrc", "../a.pdf", "a/b.pdf", "a\\b.pdf", "a b.pdf", "a;b.pdf"] {
      assert!(!is_plain_name(bad), "{bad}");
    }
  }

  #[test]
  fn never_writes_over_a_file() {
    let dir = std::env::temp_dir().join(format!("denso-save-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let names: Vec<_> = (0..3)
      .map(|_| create_new(&dir, "a.pdf").unwrap().0.file_name().unwrap().to_string_lossy().into_owned())
      .collect();
    std::fs::remove_dir_all(&dir).unwrap();
    assert_eq!(names, ["a.pdf", "a-1.pdf", "a-2.pdf"]);
  }

  #[cfg(target_os = "linux")]
  #[test]
  fn file_links_are_escaped() {
    assert_eq!(file_uri(std::path::Path::new("/home/a b/x,1.pdf")), "file:///home/a%20b/x%2C1.pdf");
  }
}
