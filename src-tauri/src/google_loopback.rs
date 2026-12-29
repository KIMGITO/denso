//! Google sign-in on the desktop app (docs/adr/0001-google-sign-in-staff-app.md).
//!
//! Google doesn't allow sign-in inside an app's own window, so the app opens the computer's
//! browser and Google sends the person back to a one-time address on this computer
//! (http://127.0.0.1:<port>/callback). This file is that address:
//!   google_loopback_start  -> opens a listener on a free port (127.0.0.1 only) and returns it;
//!   google_loopback_wait   -> waits for Google's one reply and returns its query (code, state);
//!   google_loopback_cancel -> stops waiting.
//! The listener always closes: after the reply, on cancel, on a new start, or after the time
//! limit. Nothing here sees a password or token; the code is swapped for a token on the server.

use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

static LISTENER: Mutex<Option<TcpListener>> = Mutex::new(None);
static CANCELLED: AtomicBool = AtomicBool::new(false);

const MIN_WAIT_S: u64 = 30;
const MAX_WAIT_S: u64 = 600;
const DEFAULT_WAIT_S: u64 = 300;
const POLL: Duration = Duration::from_millis(100);
const READ_TIMEOUT: Duration = Duration::from_secs(5);
const REQUEST_MAX: usize = 8192;

const PAGE: &str = "<!doctype html><html><head><meta charset=\"utf-8\"><title>Denso POS</title></head>\
<body style=\"font-family:system-ui,sans-serif;text-align:center;padding:48px;color:#1f2937\">\
<h2>You can close this tab</h2><p>Go back to the Denso POS app to carry on.</p></body></html>";

#[tauri::command]
pub fn google_loopback_start() -> Result<u16, String> {
  let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| format!("Could not start Google sign-in: {e}"))?;
  listener.set_nonblocking(true).map_err(|e| e.to_string())?;
  let port = listener.local_addr().map_err(|e| e.to_string())?.port();
  CANCELLED.store(false, Ordering::SeqCst);
  // A sign-in started earlier and never finished is closed here (the old listener is dropped).
  *LISTENER.lock().map_err(|_| "Google sign-in is busy.".to_string())? = Some(listener);
  Ok(port)
}

#[tauri::command]
pub fn google_loopback_cancel() {
  CANCELLED.store(true, Ordering::SeqCst);
  if let Ok(mut slot) = LISTENER.lock() {
    slot.take();
  }
}

#[tauri::command]
pub async fn google_loopback_wait(timeout_secs: Option<u64>) -> Result<String, String> {
  let listener = LISTENER
    .lock()
    .map_err(|_| "Google sign-in is busy.".to_string())?
    .take()
    .ok_or_else(|| "Google sign-in was not started.".to_string())?;
  let limit = Duration::from_secs(timeout_secs.unwrap_or(DEFAULT_WAIT_S).clamp(MIN_WAIT_S, MAX_WAIT_S));
  tauri::async_runtime::spawn_blocking(move || wait_for_reply(listener, limit))
    .await
    .map_err(|e| e.to_string())?
}

/// The path and query of the first line of an HTTP request ("GET /callback?code=.. HTTP/1.1").
fn request_target(request: &str) -> Option<&str> {
  let mut parts = request.lines().next()?.split_whitespace();
  if parts.next()? != "GET" {
    return None;
  }
  parts.next()
}

fn answer(stream: &mut std::net::TcpStream, status: &str, body: &str) {
  let reply = format!(
    "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{body}",
    body.len()
  );
  let _ = stream.write_all(reply.as_bytes());
  let _ = stream.flush();
}

fn wait_for_reply(listener: TcpListener, limit: Duration) -> Result<String, String> {
  let deadline = Instant::now() + limit;
  loop {
    if CANCELLED.load(Ordering::SeqCst) {
      return Err("Google sign-in was cancelled.".into());
    }
    match listener.accept() {
      Ok((mut stream, _)) => {
        let _ = stream.set_nonblocking(false);
        let _ = stream.set_read_timeout(Some(READ_TIMEOUT));
        let mut buf = vec![0u8; REQUEST_MAX];
        let n = stream.read(&mut buf).unwrap_or(0);
        let request = String::from_utf8_lossy(&buf[..n]).into_owned();
        match request_target(&request) {
          Some(target) if target.starts_with("/callback?") => {
            answer(&mut stream, "200 OK", PAGE);
            return Ok(target.trim_start_matches("/callback?").to_string());
          }
          // A browser also asks for /favicon.ico and the like: answer and keep waiting.
          _ => answer(&mut stream, "404 Not Found", ""),
        }
      }
      Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
        if Instant::now() >= deadline {
          return Err("Google sign-in took too long. Please try again.".into());
        }
        std::thread::sleep(POLL);
      }
      Err(e) => return Err(e.to_string()),
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  /// The listener slot is shared (one sign-in at a time), so these tests take turns.
  static SERIAL: Mutex<()> = Mutex::new(());

  #[test]
  fn reads_the_callback_target() {
    assert_eq!(request_target("GET /callback?code=a&state=b HTTP/1.1\r\nHost: x\r\n"), Some("/callback?code=a&state=b"));
    assert_eq!(request_target("POST /callback?code=a HTTP/1.1"), None);
    assert_eq!(request_target(""), None);
  }

  #[test]
  fn returns_the_query_and_closes() {
    let _turn = SERIAL.lock().unwrap_or_else(|e| e.into_inner());
    let port = google_loopback_start().unwrap();
    let waiter = std::thread::spawn(|| tauri::async_runtime::block_on(google_loopback_wait(Some(MIN_WAIT_S))));
    std::thread::sleep(Duration::from_millis(300));
    let mut s = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
    s.write_all(b"GET /favicon.ico HTTP/1.1\r\n\r\n").unwrap();
    let mut s = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
    s.write_all(b"GET /callback?code=abc&state=xyz HTTP/1.1\r\n\r\n").unwrap();
    assert_eq!(waiter.join().unwrap().unwrap(), "code=abc&state=xyz");
    std::thread::sleep(Duration::from_millis(100));
    assert!(std::net::TcpStream::connect(("127.0.0.1", port)).is_err(), "listener must be closed");
  }

  #[test]
  fn cancel_stops_waiting() {
    let _turn = SERIAL.lock().unwrap_or_else(|e| e.into_inner());
    google_loopback_start().unwrap();
    let waiter = std::thread::spawn(|| tauri::async_runtime::block_on(google_loopback_wait(Some(MIN_WAIT_S))));
    std::thread::sleep(Duration::from_millis(300));
    google_loopback_cancel();
    assert!(waiter.join().unwrap().is_err());
  }
}
