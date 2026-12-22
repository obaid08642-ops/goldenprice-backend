// Combined 147: check-icons.py structural hardening. Poisoned shapes must
// FAIL cleanly (never a bypassed pass, never an uncaught traceback); the
// normal icon set passes unchanged.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const guard = process.env.ICONS_GUARD ||
  fileURLToPath(new URL("../web/scripts/check-icons.py", import.meta.url));
const KINDS = ["precious", "industrial", "energy", "agri", "crypto", "index", "stock", "forex", "construction"];
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const PY = `
import os, sys
from PIL import Image
d = sys.argv[1]; kinds = [k for k in sys.argv[2].split(",") if k]
os.makedirs(d, exist_ok=True)
for k in kinds:
    Image.new("RGBA", (384, 384), (0, 0, 0, 0)).save(os.path.join(d, k + ".webp"))
mode = sys.argv[3] if len(sys.argv) > 3 else ""
if mode == "dup":
    Image.new("RGBA", (384, 384), (0, 0, 0, 0)).save(os.path.join(d, "precious.png"))
elif mode == "gif":
    Image.new("RGBA", (384, 384), (0, 0, 0, 0)).convert("P", palette=Image.ADAPTIVE).save(os.path.join(d, "extra.png"), format="GIF", transparency=0)
elif mode == "badname":
    Image.new("RGBA", (384, 384), (0, 0, 0, 0)).save(os.path.join(d, "-bad-.png"))
elif mode == "huge":
    Image.new("RGBA", (4000, 4000), (0, 0, 0, 0)).save(os.path.join(d, "extra.png"))
elif mode == "anim":
    from PIL import ImageDraw
    a = Image.new("RGBA", (384, 384), (0, 0, 0, 0)); b = Image.new("RGBA", (384, 384), (0, 0, 0, 0))
    ImageDraw.Draw(a).rectangle([100, 100, 280, 280], fill=(255, 0, 0, 255))
    ImageDraw.Draw(b).rectangle([100, 100, 280, 280], fill=(0, 0, 255, 255))
    a.save(os.path.join(d, "extra.png"), save_all=True, append_images=[b], duration=100, loop=0)
elif mode == "opaque":
    Image.new("RGBA", (384, 384), (255, 0, 0, 255)).save(os.path.join(d, "extra.png"))
elif mode == "trunc":
    p = os.path.join(d, "extra.png")
    Image.new("RGBA", (384, 384), (0, 0, 0, 0)).save(p)
    data = open(p, "rb").read(); open(p, "wb").write(data[:40])
`;

function run(mode = "", kinds = KINDS) {
  return new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "icons147-"));
    const icons = path.join(dir, "public/icons3d");
    const finish = () => {
      const child = spawn("python3", [guard], { cwd: dir });
      let out = "";
      child.stdout.on("data", (x) => { out += x; });
      child.stderr.on("data", (x) => { out += x; });
      child.on("close", (status) => { fs.rmSync(dir, { recursive: true, force: true }); resolve({ status, out }); });
    };
    if (mode === "missing-dir") return finish();
    const mk = spawn("python3", ["-c", PY, icons, kinds.join(","), mode]);
    let err = "";
    mk.stderr.on("data", (x) => { err += x; });
    mk.on("close", (s) => {
      if (s !== 0) { fs.rmSync(dir, { recursive: true, force: true }); return resolve({ status: -1, out: "fixture: " + err }); }
      if (mode === "symlink") {
        const outside = path.join(dir, "outside.webp");
        fs.copyFileSync(path.join(icons, "precious.webp"), outside);
        fs.rmSync(path.join(icons, "precious.webp"));
        fs.symlinkSync(outside, path.join(icons, "precious.webp"));
      }
      if (mode === "subdir") fs.mkdirSync(path.join(icons, "extra.png"));
      finish();
    });
  });
}
const cleanFail = async (name, mode, kinds) => {
  const r = await run(mode, kinds);
  ok(name, r.status === 1 && !/Traceback|FileNotFoundError|IsADirectoryError/.test(r.out),
    `status=${r.status} out=${r.out.slice(0, 240)}`);
};

{ const r = await run(); ok("normal set passes", r.status === 0 && /OK \(9 icons\)/.test(r.out), r.out); }
await cleanFail("missing icons dir fails cleanly", "missing-dir");
await cleanFail("duplicate id png+webp rejected", "dup");
await cleanFail("gif bytes named .png rejected by format", "gif");
await cleanFail("dash-edged id rejected", "badname");
await cleanFail("symlinked icon rejected", "symlink");
await cleanFail("directory named .png rejected cleanly", "subdir");
await cleanFail("oversized dimensions rejected", "huge");
await cleanFail("animated png rejected", "anim");
await cleanFail("opaque corners rejected", "opaque");
await cleanFail("truncated png rejected cleanly", "trunc");
await cleanFail("missing category rejected", "", KINDS.filter((k) => k !== "forex"));
await cleanFail("empty set rejected", "", []);

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
