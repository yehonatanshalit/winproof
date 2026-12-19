// Loaded by ESLint's workers in a scan of many files. See lintIn() in scan.js.
import { eslintConfig } from "./eslint-config.js";

export default await eslintConfig({ sourceType: "module", typescript: true });
