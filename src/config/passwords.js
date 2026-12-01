const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const derive = require("node:util").promisify(scrypt);
async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt, 64);
  return ["scrypt", salt, key.toString("hex")].join("$");
}
async function matches(password, stored) {
  if (typeof password !== "string" || !stored) return false;
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt" || !/^[0-9a-f]{128}$/.test(parts[2])) return false;
  const key = await derive(password, parts[1], 64);
  return timingSafeEqual(key, Buffer.from(parts[2], "hex"));
}
module.exports = { hashPassword, matches };
