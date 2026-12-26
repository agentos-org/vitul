fn main() {
  // Cargo prepends the subcommand name when invoking cargo-vitul.
  let mut args = std::env::args_os().skip(1).peekable();
  if args.peek().is_some_and(|arg| arg == "vitul") {
    args.next();
  }
  if let Err(error) = vitul_cli::run_vitul_with_args(args.collect()) {
    eprintln!("error: {error:#}");
    std::process::exit(1);
  }
}
