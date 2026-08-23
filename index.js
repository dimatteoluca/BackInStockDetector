const puppeteer = require("puppeteer");
const axios = require("axios");
const fs = require("fs");
const path = require("path");
const config = require("./config");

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
    const formData = {
        chat_id: config.chatId,
        caption,
        photo: fs.createReadStream(imagePath)
    };
    await axios.post(url, formData, {
        headers: formData.getHeaders?.()
    });
}

async function checkProduct(product) {
    console.log(`🔍 Controllo: ${product.name}`);

    const browser = await puppeteer.launch({
        headless: "new",
        args: ["--no-sandbox", "--disable-setuid-sandbox"]
    });

    const page = await browser.newPage();
    await page.goto(product.url, { waitUntil: "networkidle2" });

    // Seleziona variante
    if (product.variantSelector && product.variantValue) {
        await page.select(product.variantSelector, product.variantValue);
        await page.waitForTimeout(1500);
    }

    // Verifica sold out
    const soldOut = await page.$(product.soldOutSelector);

    if (soldOut) {
        console.log(`❌ ${product.name}: ancora sold out`);
    } else {
        console.log(`🎉 ${product.name}: DISPONIBILE!`);

        const screenshotPath = `${product.name.replace(/\s+/g, "_")}.png`;
        await page.screenshot({ path: screenshotPath, fullPage: true });

        const message = `🎉 <b>${product.name} è DISPONIBILE!</b>\n\n🔗 <a href="${product.url}">Apri il prodotto</a>`;
        await sendTelegramText(message);

        await sendTelegramPhoto(screenshotPath, `📸 Screenshot: ${product.name}`);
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
