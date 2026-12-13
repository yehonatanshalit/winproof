// Parses only as CommonJS (top-level return), so the CLI needs its second pass.
const os = require("node:os");
if (!os) return;
module.exports = os.homedir();
