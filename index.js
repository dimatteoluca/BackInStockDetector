require("dotenv").config();

const puppeteer = require("puppeteer-extra");
const StealthPlugin = require("puppeteer-extra-plugin-stealth");
puppeteer.use(StealthPlugin());

const axios = require("axios");
const fs = require("fs");
const path = require("path");
const FormData = require("form-data");
const config = require("./config");

async function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function sendTelegramText(msg) {
    const url = `https://api.telegram.org/bot${config.telegramToken}/sendMessage`;
    await axios.post(url, {
        chat_id: config.chatId,
        text: msg,
        parse_mode: "HTML"
    });
}

async function sendTelegramPhoto(imagePath, caption) {
    const url = `https://api.telegram.org/bot${config.telegramToken}/sendPhoto`;

    const form = new FormData();
    form.append("chat_id", config.chatId);
    form.append("caption", caption);
    form.append("photo", fs.createReadStream(imagePath));

    await axios.post(url, form, {
        headers: form.getHeaders()
    });
}

async function checkProduct(product) {
    console.log(`🔍 Controllo: ${product.name}`);

    const browser = await puppeteer.launch({
        headless: "new",
        args: [
            "--no-sandbox",
            "--disable-setuid-sandbox",
            "--disable-dev-shm-usage",
            "--disable-gpu",
            "--window-size=1920,1080"
        ]
    });

    const page = await browser.newPage();

    await page.setUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    );

    await page.goto(product.url, { waitUntil: "domcontentloaded" });
    await wait(1500);

    if (product.variantSelector && product.variantValue) {
        try {
            console.log(`⏳ Attendo wrapper del select...`);
            await page.waitForSelector('.Select_selectWrapper__HGI2R', { timeout: 30000 });

            console.log(`⏳ Attendo che il select abbia opzioni...`);
            const selectReady = await page.waitForFunction(() => {
                const el = document.querySelector('#select-variant');
                return el && el.options && el.options.length > 0;
            }, { timeout: 30000 }).catch(() => false);

            if (!selectReady) {
                console.log(`⚠️ Select non trovato, continuo senza selezionare variante`);
            } else {
                console.log(`🔧 Seleziono variante...`);
                await page.select(product.variantSelector, product.variantValue);
                await wait(1500);
            }

        } catch (err) {
            console.log(`⚠️ Errore selezione variante: ${err.message}`);
        }
    }

    // Controlla eventuali redirect
    if (page.url() !== product.url) {
        console.log(`⚠️ Redirect rilevato: ${page.url()}`);
    }

    // Analizza lo stato reale della pagina
    const pageState = await page.evaluate(() => {
        const bodyText = document.body.innerText;

        if (bodyText.includes("Page not found")) {
            return "not_found";
        }

        const hasVariantSelector =
            document.querySelector("#select-variant") !== null;

        const hasSoldOut =
            document.querySelector('[data-selector="sold-out"]') !== null;

        if (!hasVariantSelector) {
            return "invalid_product_page";
        }

        if (hasSoldOut) {
            return "sold_out";
        }

        return "available";
    });

    switch (pageState) {
        case "not_found":
            console.log(`🚫 ${product.name}: pagina non trovata`);
            break;

        case "invalid_product_page":
            console.log(`⚠️ ${product.name}: pagina prodotto non valida`);
            break;

        case "sold_out":
            console.log(`❌ ${product.name}: ancora sold out`);
            break;

        case "available":
            console.log(`🎉 ${product.name}: DISPONIBILE!`);

            const screenshotPath =
                `${product.name.replace(/\s+/g, "_")}.png`;

            await page.screenshot({
                path: screenshotPath,
                fullPage: true
            });

            const message =
                `🎉 <b>${product.name} è DISPONIBILE!</b>\n\n` +
                `🔗 ${product.url}Apri il prodotto</a>`;

            await sendTelegramText(message);
            await sendTelegramPhoto(
                screenshotPath,
                `📸 Screenshot: ${product.name}`
            );

            break;

        default:
            console.log(`⚠️ ${product.name}: stato pagina sconosciuto`);
            break;
    }

    await browser.close();
}

async function main() {
    const productsDir = path.join(__dirname, "products");
    const files = fs.readdirSync(productsDir).filter(f => f.endsWith(".json"));

    for (const file of files) {
        const product = JSON.parse(fs.readFileSync(path.join(productsDir, file)));
        await checkProduct(product);
    }
}

main();
