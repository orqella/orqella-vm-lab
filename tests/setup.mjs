import test from "node:test";
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");

test("check setup without repeating a create, cancel before disk creation and return to a console", async t => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:390,height:740}});
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(() => {
    const ctx = {node:{name:"Studio"},config:{}};
    let first = true, cancelled = false;
    window.posts = [];
    window.orqella = {
      ready(fn) { fn(ctx); },
      onContext(fn) { window.pause = paused => fn({...ctx,paused}); },
      async loadFrame(frame, url) { frame.srcdoc = `<button>${url}</button>`; },
      async call(method, args) {
        if (args.method === "POST") posts.push(args.path);
        switch (args.path) {
          case "/api/status": return {ready:true,qemu:true,free_disk_gb:33,available_memory_mb:5000};
          case "/api/images": return {images:[{id:"demo",name:"Test",support:"Automated",acceleration:"kvm"}]};
          case "/api/vms": return {vms:[{name:"existing",running:true}]};
          case "/api/vms/create": return {id:"a"};
          case "/api/jobs/a":
            if (first) { first = false; throw Error("lost"); }
            return {id:"a",status:cancelled ? "cancelled" : "running",cancellable:!cancelled};
          case "/api/jobs/cancel": cancelled = true; return {requested:true};
          default: return {};
        }
      },
    };
  });
  await page.goto(new URL("../ui/index.html", import.meta.url).href);
  await page.click("#newToggle");
  assert.match(await page.innerText("#preflight"), /Studio.*Automated.*kvm.*33 GiB.*5000 MB/);
  await page.fill("#vmName","demo");
  await page.click("#createButton");
  await page.getByText(/Setup status unknown/).waitFor();
  assert.ok(await page.isDisabled("#createButton"));
  await page.click("#checkJob");
  await page.locator("#cancelSetup").waitFor();
  await page.evaluate(() => { pause(true); pause(false); });
  await page.click("#cancelSetup");
  await page.getByText(/Cancelled before disk/).waitFor();
  assert.equal(await page.isDisabled("#createButton"),false);
  await page.click("[data-action=destroy]");
  await page.getByText(/keys and its disk on Studio/).waitFor();
  await page.keyboard.press("Escape");
  await page.click("[data-action=console]");
  await page.frameLocator("#consoleFrame").getByText(/console.html\?name=existing/).waitFor();
  await page.click("#consoleClose");
  assert.deepEqual(await page.evaluate(() => posts), ["/api/vms/create","/api/jobs/cancel"]);
  assert.deepEqual(errors, []);
});
