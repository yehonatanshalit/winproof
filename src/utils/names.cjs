"use strict";
// CommonJS, because the preload of `winproof run` uses it in every version of Node.

const DEVICE = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;
const FORBIDDEN = /[<>:"|?*\\\u0001-\u001f]/;

/** The character that Windows does not allow in this file name, as a sentence, or null. */
function characterProblem(name) {
  const character = FORBIDDEN.exec(name)?.[0];
  return character ? `'${printable(character)}' is not allowed in a name` : null;
}

/** Why git cannot check out a file or folder with this name on Windows, or null. */
function nameProblem(name) {
  // Node can write these two, because it uses long paths (\\\\?\\). git and most other programs cannot.
  if (DEVICE.test(name)) return "it is the name of a device, with any extension";
  const problem = characterProblem(name);
  if (problem) return problem;
  if (/[. ]$/.test(name) && !/^\.{1,2}$/.test(name)) return "a name cannot end with a dot or a space";
  return null;
}

function printable(text) {
  return text.replace(/[\u0000-\u001f]/g, (c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, "0")}`);
}

module.exports = { characterProblem, nameProblem, printable };
