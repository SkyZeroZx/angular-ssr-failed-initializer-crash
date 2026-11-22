// Scenario L3. The policy the Node.js documentation asks for: an 'uncaughtException' handler that
// logs and exits ("It is not safe to resume normal operation after 'uncaughtException'").
// Loaded with `node --import`, before the server file, which is not modified.
process.on('uncaughtException', (error) => {
  console.error('fatal: uncaught exception, exiting:', error?.message ?? error);
  process.exit(1);
});
