const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

async function main() {
  const root = path.resolve(__dirname, "..");
  const assets = path.join(root, "assets");
  await fs.promises.mkdir(assets, { recursive: true });
  const jobs = [
    ["qresto-icon.svg", "qresto-icon.png", 1024],
    ["qresto-splash.svg", "qresto-splash.png", 1024],
    ["qresto-logo.svg", "qresto-logo.png", 1024],
  ];
  for (const [source, target, size] of jobs) {
    const input = path.join(assets, source);
    const output = path.join(assets, target);
    if (!fs.existsSync(input)) throw new Error(`Missing brand asset: ${input}`);
    await sharp(input).resize(size, size, { fit: "contain" }).png().toFile(output);
    process.stdout.write(`Generated ${target}\n`);
  }
}
main().catch((error) => { console.error(error); process.exit(1); });
