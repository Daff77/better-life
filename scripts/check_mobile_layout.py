"""Regression checks for the Expo web layout against a disposable local backend.

Run from the workspace root after installing mobile and backend dependencies:
    python -m pip install playwright
    python -m playwright install chromium
    python scripts/check_mobile_layout.py
Set CHROMIUM_EXECUTABLE to use a locally installed Chromium binary.
"""

import os
import socket
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
MOBILE = ROOT / "mobile"
BACKEND = ROOT / "backend"
SERVER = """
const path = require("path");
const base = process.env.QA_BACKEND;
require(path.join(base, "node_modules/tsx/dist/cjs/index.cjs"));
const { app, createExpoWebRouter } = require(path.join(base, "src/index.ts"));
app.use(createExpoWebRouter(process.env.QA_WEB));
app.listen(+process.env.PORT, "127.0.0.1", () => console.log("layout-ready"));
"""


def export_web(folder, origin):
    subprocess.run(
        [
            "node", "node_modules/expo/bin/cli", "export", "--platform", "web",
            "--output-dir", str(folder), "--max-workers", "2",
        ],
        cwd=MOBILE,
        env=dict(os.environ, CI="1", EXPO_PUBLIC_API_URL=origin),
        check=True,
    )


def login(page, origin):
    account = dict(
        email="layout@example.com",
        phone="08129876543",
        name="Pengguna Pengujian Layar Kecil",
        password="Test_layout_9324",
    )
    response = page.request.post(origin + "/api/auth/register", data=account)
    if not response.ok:
        raise RuntimeError(f"Local registration failed ({response.status})")
    page.goto(origin + "/login")
    page.get_by_placeholder("nama@email.com").fill(account["email"])
    page.get_by_placeholder("Masukkan kata sandi").fill(account["password"])
    page.get_by_text("Masuk ke Akun", exact=True).last.click()
    for step in range(1, 7):
        page.get_by_text(f"{step}/8", exact=True).last.wait_for()
        page.get_by_text("Lanjutkan", exact=True).last.click()
    page.get_by_text("Lihat Hasil Personalisasi", exact=True).last.click()
    page.get_by_text("Mulai Better Life", exact=True).last.click()
    page.get_by_label("Catat makanan", exact=True).first.wait_for()


# Scroll the visible panel with a real gesture. Playwright's locator.click() may
# force hidden ancestors to scroll, making an unreachable action look reachable.
def swipe(session, page, width, height):
    for i in range(13):
        session.send("Input.dispatchTouchEvent", {
            "type": "touchStart" if not i else "touchMove",
            "touchPoints": [{"x": width * 0.57, "y": height * (0.78 - i * 0.04)}],
        })
        page.wait_for_timeout(17)
    session.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    page.wait_for_timeout(380)


def reachable(control):
    return control.evaluate("""el => {
        const rect = el.getBoundingClientRect();
        if (rect.top < -1 || rect.left < -1 || rect.bottom > innerHeight + 1 ||
            rect.right > innerWidth + 1 || rect.height < 40) return false;
        return [0.15, 0.5, 0.85].every(f => el.contains(document.elementFromPoint(
            rect.left + rect.width / 2, rect.top + f * rect.height)));
    }""")


def check_layout(browser, origin, captures):
    page = browser.new_page(
        viewport={"width": 360, "height": 800}, has_touch=True,
        reduced_motion="reduce", service_workers="block",
    )
    page.set_default_timeout(15000)
    session = page.context.new_cdp_session(page)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.route("**/*", lambda route: route.continue_()
               if route.request.url.startswith(origin + "/") else route.abort())
    failures = []

    def record(name, ok, detail):
        page.screenshot(path=captures / (name + ".png"))
        if not ok:
            failures.append(f"{name}: {detail}")
        print("PASS" if ok else "FAIL", name, detail, flush=True)

    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(origin + "/login")
    google = page.get_by_label("Masuk dengan Google", exact=True).last
    google.wait_for()
    page.wait_for_timeout(500)
    record("320-login", reachable(google), google.bounding_box())
    page.set_viewport_size({"width": 360, "height": 800})
    login(page, origin)

    for width, height in [(320, 568), (360, 640), (360, 800), (412, 915)]:
        page.set_viewport_size({"width": width, "height": height})
        page.goto(origin + "/profile")
        gear = page.get_by_label("Pengaturan", exact=True).first
        gear.wait_for()
        page.wait_for_timeout(450)
        record(f"{width}x{height}-profile", reachable(gear), gear.bounding_box())
        gear.click()
        page.wait_for_url("**/settings")
        logout = page.get_by_label("Keluar akun", exact=True).last
        logout.wait_for()
        page.wait_for_timeout(600)
        record(f"{width}x{height}-settings", reachable(logout), logout.bounding_box())
        if width == 320:
            for title, target in [
                ("Pola makan dan alergi", "food-preferences"),
                ("Pengingat", "reminders"),
                ("Langkah dan perangkat", "steps"),
                ("Akun dan data", "account-data"),
                ("Bantuan", "help"),
            ]:
                page.get_by_label(title, exact=True).last.click()
                page.wait_for_url("**/" + target)
                page.wait_for_timeout(550)
                record(f"320-{target}", not errors and page.evaluate(
                    "document.documentElement.scrollWidth <= innerWidth"
                ), errors.copy())
                if target == "food-preferences":
                    page.get_by_label("Masukkan bahan yang dihindari", exact=True).last.fill("daun ketumbar")
                    page.get_by_label("Tambahkan bahan yang dihindari", exact=True).last.click()
                    page.get_by_label("Simpan pola makan dan alergi", exact=True).last.click()
                    page.get_by_text("Preferensi disimpan.", exact=False).last.wait_for()
                    page.reload()
                    ingredient = page.get_by_label("Hapus daun ketumbar dari bahan yang dihindari", exact=True).last
                    ingredient.wait_for()
                    ingredient.click()
                    page.get_by_label("Simpan pola makan dan alergi", exact=True).last.click()
                    page.get_by_text("Preferensi disimpan.", exact=False).last.wait_for()
                page.go_back()
                page.wait_for_url("**/settings")
        for flow, route, action in [
            ("target", "profile", "Ubah data dan target"),
            ("meal", "meals", "Catat Greek-Yogurt Berry Parfait"),
            ("manual", "meals", "Catat Greek-Yogurt Berry Parfait"),
        ]:
            page.goto(origin + "/" + route)
            page.get_by_label(action, exact=True).first.click()
            if flow == "manual":
                page.get_by_label("Ketik nama makanan sendiri", exact=True).first.click()
            save = page.get_by_role("button", name="Simpan", exact=True).last
            save.wait_for(state="attached")
            page.wait_for_timeout(350)
            for _ in range(4):
                if reachable(save):
                    break
                swipe(session, page, width, height)
            record(f"{width}x{height}-{flow}", reachable(save), save.bounding_box())

    # Only the isolated page's status response is synthetic. No payment requests.
    page.route(origin + "/api/subscription/status", lambda route: route.fulfill(json={
        "tier": "premium", "status": "premium_active", "isPremium": True, "planId": "monthly",
    }))
    page.goto(origin + "/analytics", wait_until="domcontentloaded")
    legend = page.get_by_text("Di atas target", exact=True).first
    legend.wait_for(state="attached")
    for width in (320, 360, 412, 768, 1280):
        page.set_viewport_size({"width": width, "height": 720})
        page.wait_for_timeout(400)
        # Move vertically only. scrollIntoView can also pan overflow-hidden containers.
        legend.evaluate("""el => {
            for (let a = el.parentElement; a; a = a.parentElement) {
                if (/auto|scroll/.test(getComputedStyle(a).overflowY)) {
                    a.scrollTop += el.getBoundingClientRect().y - 380;
                    break;
                }
            }
        }""")
        page.wait_for_timeout(240)
        labels = legend.evaluate("""el => [...el.parentElement.parentElement.children].map(item => {
            const r = item.getBoundingClientRect();
            return [item.innerText, Math.round(r.x), Math.round(r.right)];
        })""")
        record(f"{width}-legend", len(labels) == 4 and all(
            left >= 0 and right <= width for _, left, right in labels
        ), labels)

        if width == 320:
            days = page.get_by_text("Min", exact=True).first.evaluate("""el => {
                const row = el.parentElement.parentElement.parentElement;
                const clip = row.closest('[style*="overflow-x: auto"]') || row.parentElement.parentElement;
                const box = clip.getBoundingClientRect();
                return [...row.querySelectorAll('[role=button]')].map(bar => {
                    const r = bar.getBoundingClientRect();
                    return [bar.innerText, r.left >= box.left - 1 && r.right <= box.right + 1];
                });
            }""")
            record("320-week", len(days) == 7 and all(visible for _, visible in days), days)

    # Keep the photo in this browser. Intercept inference and exercise the
    # review, serving math, and real local journal path with a known estimate.
    page.route(origin + "/api/assistant/photo", lambda route: route.fulfill(json={
        "estimate": dict(
            title="Nasi dan ayam", portion="1 piring", notes="Perkiraan",
            calories=523, calorieMin=460, calorieMax=620,
            proteinGrams=29, carbsGrams=62, fatGrams=17,
            items=[
                dict(title="Nasi", portion="1 mangkuk", calories=223,
                     proteinGrams=5, carbsGrams=52, fatGrams=1),
                dict(title="Ayam", portion="1 potong", calories=300,
                     proteinGrams=24, carbsGrams=10, fatGrams=16),
            ],
        )
    }))
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(origin + "/")
    page.get_by_label("Sarapan, 0 kalori", exact=True).first.click()
    page.get_by_label("Estimasi dari foto makanan", exact=True).first.click()
    with page.expect_file_chooser() as picker:
        page.get_by_text("Pilih dari galeri", exact=True).last.click()
    picker.value.set_files(str(MOBILE / "assets/images/meal-photos/lunch.jpg"))
    page.get_by_text("Estimasi kalori", exact=True).last.click()
    page.get_by_label("Ubah Ayam", exact=True).first.click()
    page.get_by_text("Hapus makanan", exact=True).last.click()
    page.get_by_text("Total 223 kkal", exact=True).wait_for()
    page.get_by_text("Tambah bahan atau lauk", exact=True).last.click()
    page.get_by_label("Cari bahan atau lauk", exact=True).fill("tempe")
    page.locator('[aria-label^="Tambahkan "]').first.click()
    page.get_by_label("Jumlah porsi dari foto", exact=True).fill("1,5")
    page.get_by_text("Total 623 kkal", exact=True).wait_for()
    page.get_by_text("Catat makanan", exact=True).last.click()
    page.get_by_text("Lihat jurnal", exact=True).last.click()
    breakfast = page.locator('[aria-label="Sarapan, 623 kalori"]:visible').first
    breakfast.wait_for()
    breakfast.scroll_into_view_if_needed()
    record("320-photo-journal", not errors, "623 kkal")

    def label(value):
        return page.get_by_label(value, exact=True).last

    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(origin + "/")
    label("Makan malam, 0 kalori").click()
    label("Postingan").click()
    page.wait_for_url("**/food-posts?**")
    label("Buat postingan").click()
    label("Resep").click()
    with page.expect_file_chooser() as upload:
        label("Pilih dari galeri").click()
    upload.value.set_files(str(MOBILE / "assets/images/meal-photos/dinner.jpg"))
    label("Ganti foto").wait_for()
    page.screenshot(path=captures / "320-compose.png")
    for field, value in [
        ("Nama makanan", "Salmon panggang"), ("Cerita (opsional)", "Menu keluarga"),
        ("Bahan dan takaran", "Salmon 150 g\nBayam 50 g"), ("Cara membuat", "Panggang salmon."),
        ("Ukuran satu porsi", "1 potong (200 g)"), ("Kalori (kkal)", "320"),
        ("Protein (g)", "30"), ("Karbohidrat (g)", "5,5"), ("Lemak (g)", "19"), ("Serat (g)", "2"),
    ]:
        label(field).fill(value)
    assert label("Jadikan template Chef Better Life").count() == 0
    label("Terbitkan resep").click()
    label("Catat Salmon panggang").wait_for()
    page.get_by_label("Salmon panggang", exact=True).last.wait_for()
    record("320-recipe-post", label("Hapus Salmon panggang").is_visible(), "owned recipe")
    label("Filter Resep").click()
    label("Cari makanan atau chef").fill("bayam")
    label("Lihat resep Salmon panggang").click()
    page.get_by_text("Panggang salmon.", exact=True).last.wait_for()
    label("Catat Salmon panggang").click()
    label("Tambah porsi").click()
    page.get_by_text("1.5 × 1 potong (200 g)", exact=True).last.wait_for()
    page.wait_for_timeout(400)
    page.screenshot(path=captures / "320-log-post.png")
    page.get_by_role("button", name="Simpan", exact=True).last.click()
    page.get_by_text("Tercatat di Makan malam", exact=True).last.wait_for()
    page.get_by_text("Tercatat di Makan malam", exact=True).last.wait_for(state="hidden")
    label("Kembali").click()
    dinner = page.locator('[aria-label="Makan malam, 480 kalori"]:visible').first
    dinner.wait_for()
    dinner.scroll_into_view_if_needed()
    record("320-post-journal", not errors, "480 kkal")

    if errors or failures:
        raise RuntimeError("\n".join(errors + failures))


def main():
    output = Path(tempfile.mkdtemp(prefix="better-life-layout-"))
    print(f"Captures: {output}", flush=True)
    with tempfile.TemporaryDirectory(prefix="better-life-web-") as temp:
        web = Path(temp) / "web"
        with socket.socket() as slot:
            slot.bind(("127.0.0.1", 0))
            port = slot.getsockname()[1]
        origin = f"http://127.0.0.1:{port}"
        export_web(web, origin)
        server = subprocess.Popen(
            ["node", "-e", SERVER], cwd=temp,
            env=dict(os.environ, QA_WEB=str(web), QA_BACKEND=str(BACKEND),
                     NODE_ENV="test", PORT=str(port), DATABASE_URL="pglite://memory",
                     SERVE_EXPO_WEB="false", CORS_ORIGIN=origin),
            stdout=subprocess.PIPE, text=True, encoding="utf8", errors="replace",
        )
        try:
            for line in server.stdout:
                if line.strip() == "layout-ready":
                    break
            else:
                raise RuntimeError("Local QA server did not start")
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(
                    headless=True, executable_path=os.environ.get("CHROMIUM_EXECUTABLE")
                )
                try:
                    check_layout(browser, origin, output)
                finally:
                    browser.close()
        finally:
            server.terminate()
            server.wait()


if __name__ == "__main__":
    main()
