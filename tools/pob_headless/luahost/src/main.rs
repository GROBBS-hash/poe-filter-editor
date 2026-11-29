// Runs a Lua file with LuaJIT from a given lua51.dll:  luahost <dir with lua51.dll> <script.lua> [args...]
use libloading::{Library, Symbol};
use std::ffi::{c_char, c_int, c_void, CStr, CString};
type St = *mut c_void;
fn main() {
    let a: Vec<String> = std::env::args().collect();
    unsafe {
        let lib = Library::new(format!("{}/lua51.dll", a[1])).expect("load lua51.dll");
        let newstate: Symbol<unsafe extern "C" fn() -> St> = lib.get(b"luaL_newstate").unwrap();
        let openlibs: Symbol<unsafe extern "C" fn(St)> = lib.get(b"luaL_openlibs").unwrap();
        let loadfile: Symbol<unsafe extern "C" fn(St, *const c_char) -> c_int> = lib.get(b"luaL_loadfile").unwrap();
        let pcall: Symbol<unsafe extern "C" fn(St, c_int, c_int, c_int) -> c_int> = lib.get(b"lua_pcall").unwrap();
        let tolstring: Symbol<unsafe extern "C" fn(St, c_int, *mut usize) -> *const c_char> = lib.get(b"lua_tolstring").unwrap();
        let pushstring: Symbol<unsafe extern "C" fn(St, *const c_char)> = lib.get(b"lua_pushstring").unwrap();
        let L = newstate(); openlibs(L);
        let f = CString::new(a[2].clone()).unwrap();
        if loadfile(L, f.as_ptr()) != 0 { eprintln!("load: {}", CStr::from_ptr(tolstring(L, -1, std::ptr::null_mut())).to_string_lossy()); std::process::exit(1); }
        let extra = &a[3..];
        for s in extra { let c = CString::new(s.clone()).unwrap(); pushstring(L, c.as_ptr()); }
        if pcall(L, extra.len() as c_int, 0, 0) != 0 { eprintln!("error: {}", CStr::from_ptr(tolstring(L, -1, std::ptr::null_mut())).to_string_lossy()); std::process::exit(1); }
    }
}
