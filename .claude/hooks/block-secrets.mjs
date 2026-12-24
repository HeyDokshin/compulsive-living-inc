// PreToolUse hook: refuse to read or write files that look like secrets.
// Exit code 2 blocks the tool call and shows stderr to Claude.
import { readFileSync } from 'node:fs';

const SECRET_PATH = /(^|\/)(\.env(\..+)?|[^/]*\.pem|credentials[^/]*|secrets\/.*)$/i;

let filePath = '';
try {
  filePath = JSON.parse(readFileSync(0, 'utf8')).tool_input?.file_path ?? '';
} catch {
  process.exit(0);
}

if (SECRET_PATH.test(filePath)) {
  console.error(`Blocked: ${filePath} looks like a secret file.`);
  process.exit(2);
}
