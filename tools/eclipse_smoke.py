"""Exercise Eclipse against the development fixtures. Start npm run dev first."""
import os
import sys

from playwright.sync_api import expect, sync_playwright

base = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:1432").rstrip("/")
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1240, "height": 860})
    page.set_default_timeout(30000)
    expect.set_options(timeout=15000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**", lambda route: route.abort())

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def go(label):
        page.locator(".side").get_by_role("button", name=label, exact=True).click()

    page.goto(base + "/preview-app.html?setup")
    for label in ("Path of Exile 2", "Choose base filter", "Name filter", "Create filter", "Open Home"):
        button(label).click()
    expect(page.locator("h1")).to_have_text("League Start")

    page.goto(base + "/preview-app.html")
    page.locator(".tn-time button").first.click()
    expect(page.locator(".tn-card.run")).to_contain_text("Run 2 Ritual")
    button("Customise").click()
    page.locator(".ec-choices").get_by_text("My edits", exact=True).click()
    button("Done").click()
    page.reload()
    page.locator(".ec-shortcuts").get_by_text("My edits").click()
    page.get_by_label("Search edits").fill("nonexistent example")
    button("Clear filters").click()
    page.locator(".ec-pin").click()

    go("Compare drops")
    button("Levelling").click()
    expect(page.locator(".ec-compare")).to_contain_text("Area level 30")
    button("Maps").click()
    expect(page.locator(".ec-compare")).to_contain_text("Area level 80")
    page.locator(".ec-toolbar").get_by_text("Now hidden").click()
    rows = page.locator("button.ec-drop-row")
    expect(rows).to_have_count(1)
    rows.click()
    button("Edit item").click()
    expect(page.locator(".find-panel")).to_be_visible()
    page.keyboard.press("Alt+ArrowLeft")
    expect(page.locator(".ec-compare")).to_be_visible()
    page.keyboard.press("Alt+ArrowRight")
    expect(page.locator(".find-panel")).to_be_visible()

    go("Home")
    button("Edit an item").click()
    page.locator(".srch input").fill("Divine")
    page.locator(".srch").get_by_text("Divine Orb", exact=True).first.wait_for()
    page.keyboard.press("Enter")
    expect(page.locator(".find-panel")).to_contain_text("Divine Orb")
    go("Home")
    page.get_by_role("radio", name="PoE 2", exact=True).click()
    expect(page.locator("h1")).to_have_text("Red maps - D2 sounds")
    page.set_viewport_size({"width": 760, "height": 520})
    page.get_by_title("Collapse sidebar").click()
    expect(page.get_by_title("Expand sidebar")).to_be_visible()
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    page.goto(base + "/preview-qm.html?state=show")
    expect(page.locator(".qm-seg")).to_be_visible()
    page.goto(base + "/preview.html")
    expect(page.locator(".ec-trade")).to_contain_text("Search trade")
    browser.close()
    assert not errors, errors
    print("Eclipse fixture checks passed.")
