// --- STATE & DATA ---
console.log('Script loaded successfully!');
// Lookup map: product name -> actual image filename (correct extension per file)
const PRODUCT_IMAGE_MAP = {
    "Rice":       "./Images/Rice.png",
    "Chicken":    "./Images/Chicken.webp",
    "Ngohiong":   "./Images/Ngohiong.jpg",
    "Siomai":     "./Images/Siomai.webp",
    "Lumpia":     "./Images/Lumpia.jpg",
    "Bola-Bola":  "./Images/Bola-Bola.jpg",
    "SoftDrinks": "./Images/SoftDrinks.png"
};

let products = [
    { id: 1, name: "Rice",       price: 12, icon: "bowl-food",    image: PRODUCT_IMAGE_MAP["Rice"] },
    { id: 2, name: "Chicken",    price: 50, icon: "bone",          image: PRODUCT_IMAGE_MAP["Chicken"] },
    { id: 3, name: "Ngohiong",   price: 12, icon: "hamburger",     image: PRODUCT_IMAGE_MAP["Ngohiong"] },
    { id: 4, name: "Siomai",     price: 30, icon: "cooking-pot",   image: PRODUCT_IMAGE_MAP["Siomai"] },
    { id: 5, name: "Lumpia",     price:  8, icon: "carrot",        image: PRODUCT_IMAGE_MAP["Lumpia"] },
    { id: 6, name: "Bola-Bola", price: 10, icon: "meat",          image: PRODUCT_IMAGE_MAP["Bola-Bola"] },
    { id: 7, name: "SoftDrinks", price: 15, icon: "brandy",        image: PRODUCT_IMAGE_MAP["SoftDrinks"] }
];

let cart = [];
let currentUser = null;
let currentUserId = null;
let currentPaymentMethod = 'cash';
let gcashCameraScanner = null;
let gcashPaymentReceived = false;

// --- API CONFIG ---
const API_URL = 'api.php';

// Initialization
document.addEventListener('DOMContentLoaded', async () => {
    console.log('[INIT] Starting QuickServe POS System...');
    // Auto‑login with default admin if no user stored
    if (!sessionStorage.getItem('qs_current_user')) {
        try {
            const res = await fetch(`${API_URL}?action=login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: 'Admin', password: '123' })
            });
            const data = await res.json();
            if (data.status === 'success') {
                currentUser = data.user.username;
                currentUserId = data.user.id;
                sessionStorage.setItem('qs_current_user', currentUser);
                sessionStorage.setItem('qs_user_id', currentUserId);
                console.log('Auto‑login successful for Admin');
                showToast('Auto‑login successful', 'success');
            }
        } catch (e) {
            console.error('Auto‑login failed', e);
        }
    }
    checkAuthStatus();
    renderMenu();
    attachGcashPaymentHandlers();
    console.log('[INIT] System ready');
});

const authSection = document.getElementById('auth-section');
const posSection = document.getElementById('pos-section');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');

const menuGrid = document.getElementById('menu-grid');
const cartItemsContainer = document.getElementById('cart-items');
const emptyCartView = document.getElementById('empty-cart');
const itemCountText = document.getElementById('item-count');
const subtotalText = document.getElementById('subtotal');
const grandTotalText = document.getElementById('grand-total');
const checkoutBtn = document.getElementById('checkout-btn');
console.log('Checkout button found:', checkoutBtn);

// Modals
const checkoutModal = document.getElementById('checkout-modal');
const receiptModal = document.getElementById('receipt-modal');
const modalTotal = document.getElementById('modal-total');

// --- AUTHENTICATION ---
function toggleAuth() {
    loginForm.classList.toggle('active-form');
    registerForm.classList.toggle('active-form');
}

// Register logic removed as per requirements.

loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value.trim();

    if (username !== 'Admin') {
        return showToast("Access Denied: Only Admin can access the system.", "error");
    }

    try {
        const res = await fetch(`${API_URL}?action=login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        const data = await res.json();
        if (data.status === 'success') {
            currentUser = data.user.username;
            currentUserId = data.user.id;
            sessionStorage.setItem('qs_current_user', currentUser);
            sessionStorage.setItem('qs_user_id', currentUserId);
            showToast("Login successful!", "success");
            loginForm.reset();
            showPOS();
        } else {
            showToast("Invalid credentials!", "error");
        }
    } catch (err) {
        showToast("Server error. Please try again.", "error");
    }
});

document.getElementById('logout-btn').addEventListener('click', () => {
    currentUser = null;
    sessionStorage.removeItem('qs_current_user');
    cart = [];
    updateCartUI();
    showAuth();
    showToast("Logged out successfully.", "success");
});

function checkAuthStatus() {
    const sessionUser = sessionStorage.getItem('qs_current_user');
    if (sessionUser) {
        currentUser = sessionUser;
        showPOS();
    } else {
        console.log('No session user found, showing Auth screen');
        showAuth();
    }
}

function showAuth() {
    posSection.classList.add('hidden');
    authSection.classList.remove('hidden');
}

function showPOS() {
    authSection.classList.add('hidden');
    document.getElementById('admin-section').classList.add('hidden');
    posSection.classList.remove('hidden');
    document.getElementById('current-user').innerText = `Welcome, ${currentUser}`;

    const adminBtn = document.getElementById('nav-admin-btn');
    if (adminBtn) {
        if (currentUser === 'Admin') {
            adminBtn.classList.remove('hidden');
        } else {
            adminBtn.classList.add('hidden');
        }
    }
}

// --- POS & CART SYSTEM ---
async function renderMenu() {
    try {
        const res = await fetch(`${API_URL}?action=get_products`);
        const dbProducts = await res.json();
        if (dbProducts && dbProducts.length > 0) {
            products = dbProducts.map(p => ({
                id: parseInt(p.id),
                name: p.name,
                price: parseFloat(p.price),
                icon: p.icon,
                image: PRODUCT_IMAGE_MAP[p.name] || `./Images/${p.name}.jpg`
            }));
        }
    } catch (err) {
        console.log("Falling back to default menu");
    }

    menuGrid.innerHTML = '';
    products.forEach(product => {
        const itemEl = document.createElement('div');
        itemEl.className = 'menu-item';
        itemEl.onclick = () => addToCart(product);

        // Show image if it exists, otherwise show a blank placeholder area
        const imagePath = product.image || PRODUCT_IMAGE_MAP[product.name] || `./Images/${product.name}.jpg`;
        const imageHTML = `<img src="${imagePath}" alt="${product.name}" class="item-image" onerror="this.style.visibility='hidden';">` ;

        itemEl.innerHTML = `
            ${imageHTML}
            <span class="item-name">${product.name}</span>
            <span class="item-price">₱${product.price.toFixed(2)}</span>
        `;
        menuGrid.appendChild(itemEl);
    });
}

function addToCart(product) {
    console.log('Adding to cart:', product);
    const existing = cart.find(item => item.id === product.id);
    if (existing) {
        existing.qty += 1;
        console.log('Increased quantity for existing item:', existing);
    } else {
        cart.push({ ...product, qty: 1 });
        console.log('Added new item to cart:', cart[cart.length - 1]);
    }
    console.log('Cart after add:', cart);
    updateCartUI();

    // Add visual feedback pulse
    checkoutBtn.style.transform = 'scale(1.05)';
    setTimeout(() => checkoutBtn.style.transform = 'scale(1)', 200);
}

function updateItemQty(productId, change) {
    const item = cart.find(i => i.id === productId);
    if (!item) return;

    item.qty += change;
    if (item.qty <= 0) {
        cart = cart.filter(i => i.id !== productId);
    }
    updateCartUI();
}

function updateCartUI() {
    const totalItems = cart.reduce((sum, item) => sum + item.qty, 0);
    const totalAmount = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);

    console.log('Updating cart UI. Cart length:', cart.length, 'Total items:', totalItems);

    itemCountText.innerText = `${totalItems} Items`;
    subtotalText.innerText = `₱${totalAmount.toFixed(2)}`;
    grandTotalText.innerText = `₱${totalAmount.toFixed(2)}`;

    if (cart.length === 0) {
        emptyCartView.style.display = 'flex';
        Array.from(cartItemsContainer.children).forEach(child => {
            if (child.id !== 'empty-cart') child.remove();
        });
        checkoutBtn.disabled = true;
        console.log('Cart is empty, button disabled');
    } else {
        emptyCartView.style.display = 'none';
        checkoutBtn.disabled = false;
        console.log('Cart has items, button enabled');

        // Remove existing cart items before re-rendering
        Array.from(cartItemsContainer.children).forEach(child => {
            if (child.id !== 'empty-cart') child.remove();
        });

        cart.forEach(item => {
            const el = document.createElement('div');
            el.className = 'cart-item';
            const imageHTML = item.image ? `
                <img src="${item.image}" class="cart-item-image" alt="${item.name}" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
            ` : '';
            const iconHTML = `
                <i class="ph ph-${item.icon || 'shopping-cart-simple'} cart-item-icon" style="${item.image ? 'display:none;' : ''}"></i>
            `;
            el.innerHTML = `
                <div class="cart-item-left">
                    ${imageHTML}
                    ${iconHTML}
                    <div class="cart-item-info">
                        <h4>${item.name}</h4>
                        <p>₱${item.price.toFixed(2)}</p>
                    </div>
                </div>
                <div class="cart-item-actions">
                    <button class="qty-btn" onclick="updateItemQty(${item.id}, -1)"><i class="ph ph-minus"></i></button>
                    <span>${item.qty}</span>
                    <button class="qty-btn" onclick="updateItemQty(${item.id}, 1)"><i class="ph ph-plus"></i></button>
                </div>
            `;
            cartItemsContainer.appendChild(el);
        });
    }

}

// --- CHECKOUT & PAYMENT ---
console.log('Adding checkout button event listener');
checkoutBtn.addEventListener('click', () => {
    console.log('Checkout button clicked!');
    console.log('Cart contents:', cart);
    console.log('Total amount:', cart.reduce((sum, item) => sum + (item.price * item.qty), 0));

    const totalAmount = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
    modalTotal.innerText = `₱${totalAmount.toFixed(2)}`;

    // Clear cash inputs
    document.getElementById('cash-amount').value = '';
    document.getElementById('cash-error').classList.add('hidden');

    // Default to cash
    currentPaymentMethod = 'cash';
    document.querySelectorAll('.pay-method').forEach(b => b.classList.remove('active'));
    document.querySelector('[data-method="cash"]').classList.add('active');
    document.getElementById('cash-input-section').classList.remove('hidden');

    checkoutModal.classList.remove('hidden');
    console.log('Modal should now be visible');
    resetPaymentUI();
});

document.querySelector('.close-modal').addEventListener('click', () => {
    checkoutModal.classList.add('hidden');
});

function resetPaymentUI() {
    gcashPaymentReceived = false;
    const confirmationText = document.getElementById('gcash-payment-confirmation-text');
    if (confirmationText) confirmationText.classList.add('hidden');
    document.getElementById('processing-section').classList.add('hidden');
    document.getElementById('confirm-payment-btn').disabled = false;
    document.getElementById('confirm-payment-btn').innerText = 'Confirm Payment';
}

document.getElementById('confirm-payment-btn').addEventListener('click', () => {
    const totalAmount = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);

    if (currentPaymentMethod === 'gcash') {
        if (!gcashPaymentReceived) {
            showToast('Please confirm that the customer payment has been received before completing the sale.', 'error');
            return;
        }

        const confirmBtn = document.getElementById('confirm-payment-btn');
        const processSection = document.getElementById('processing-section');
        confirmBtn.disabled = true;
        processSection.classList.remove('hidden');
        document.getElementById('processing-method').innerText = 'GCash (QR / Barcode)';

        setTimeout(() => {
            showToast('Transaction successful via GCash!', 'success');
            finalizeTransaction(totalAmount, totalAmount, 0);
        }, 1500);
        return;
    }

    const cashInput = document.getElementById('cash-amount');
    const cashError = document.getElementById('cash-error');

    const cashGiven = parseFloat(cashInput.value);
    if (isNaN(cashGiven) || cashGiven < totalAmount) {
        cashError.classList.remove('hidden');
        cashError.innerText = `Insufficient amount! You are short by ₱${(totalAmount - cashGiven || totalAmount).toFixed(2)}`;
        return;
    }

    const amountPaid = cashGiven;
    const change = amountPaid - totalAmount;
    cashError.classList.add('hidden');
    finalizeTransaction(totalAmount, amountPaid, change);
});


// --- RECEIPT ---
function finalizeTransaction(total, paid, change) {
    checkoutModal.classList.add('hidden');
    gcashPaymentReceived = false;

    // Populate Receipt
    const now = new Date();
    document.getElementById('receipt-date').innerText = now.toLocaleString();

    // Get total transactions for counting
    const transactions = JSON.parse(localStorage.getItem('qs_transactions')) || [];
    const transactionId = transactions.length + 1;
    const transactionCode = `QS-${String(transactionId).padStart(4, '0')}`;
    document.getElementById('receipt-code').innerText = transactionCode;

    const transactionData = {
        user_id: currentUserId,
        transaction_code: transactionCode,
        date: now.toISOString(),
        total: total,
        method: currentPaymentMethod,
        items: cart.map(i => ({ name: i.name, qty: i.qty, price: i.price }))
    };

    fetch(`${API_URL}?action=sync_transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(transactionData)
    }).then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                showToast("Transaction saved to server.", "success");
                transactions.push(transactionData);
                localStorage.setItem('qs_transactions', JSON.stringify(transactions));
            }
        }).catch(err => {
            showToast("Server save failed.", "error");
        });

    const itemsContainer = document.getElementById('receipt-items');
    itemsContainer.innerHTML = '';

    cart.forEach(item => {
        const row = document.createElement('div');
        row.className = 'receipt-item-row';
        row.innerHTML = `
            <span class="receipt-item-name">${item.name}</span>
            <span class="receipt-item-qty">x${item.qty}</span>
            <span class="receipt-item-price">₱${(item.price * item.qty).toFixed(2)}</span>
        `;
        itemsContainer.appendChild(row);
    });

    document.getElementById('receipt-total').innerText = `₱${total.toFixed(2)}`;
    document.getElementById('receipt-paid').innerText = `₱${paid.toFixed(2)}`;
    document.getElementById('receipt-change').innerText = `₱${change.toFixed(2)}`;

    receiptModal.classList.remove('hidden');
}

document.getElementById('new-transaction-btn').addEventListener('click', () => {
    receiptModal.classList.add('hidden');
    cart = [];
    updateCartUI();
});

document.getElementById('print-receipt-btn').addEventListener('click', () => {
    window.print();
});

document.getElementById('download-receipt-btn').addEventListener('click', () => {
    const receiptEl = document.querySelector('.receipt-card');
    if (!receiptEl) return;
    const code = document.getElementById('receipt-code').innerText;

    // Build a clean plain-text receipt for Word
    const date = document.getElementById('receipt-date').innerText;
    const total = document.getElementById('receipt-total').innerText;
    const paid = document.getElementById('receipt-paid').innerText;
    const change = document.getElementById('receipt-change').innerText;

    // Collect item rows
    let itemRows = '';
    document.querySelectorAll('#receipt-items .receipt-item-row').forEach(row => {
        const name = row.querySelector('.receipt-item-name')?.innerText || '';
        const qty = row.querySelector('.receipt-item-qty')?.innerText || '';
        const price = row.querySelector('.receipt-item-price')?.innerText || '';
        itemRows += `<tr><td>${name}</td><td style="text-align:center">${qty}</td><td style="text-align:right">${price}</td></tr>`;
    });

    const htmlSource = `
        <html xmlns:o='urn:schemas-microsoft-com:office:office'
              xmlns:w='urn:schemas-microsoft-com:office:word'
              xmlns='http://www.w3.org/TR/REC-html40'>
        <head><meta charset='utf-8'><title>QuickServe Receipt</title>
        <style>
            body { font-family: 'Courier New', Courier, monospace; text-align: center; margin: 40px; }
            h1  { font-size: 24pt; margin-bottom: 4px; }
            p   { margin: 2px 0; color: #555; }
            table { width: 100%; border-collapse: collapse; margin: 20px 0; text-align: left; }
            thead tr { border-bottom: 1px solid #000; }
            th, td { padding: 6px 4px; font-size: 10pt; }
            .total-row { font-weight: bold; font-size: 12pt; border-top: 1px solid #000; }
            .muted { color: #555; font-size: 10pt; }
        </style>
        </head><body>
        <h1>🍗 QuickServe</h1>
        <p>Official Receipt</p>
        <p style="color:#888; font-size:9pt">${date} &nbsp;|&nbsp; <b>${code}</b></p>
        <table>
            <thead><tr><th>Item</th><th style="text-align:center">Qty</th><th style="text-align:right">Amount</th></tr></thead>
            <tbody>${itemRows}</tbody>
        </table>
        <table>
            <tr class="total-row"><td>Total Due</td><td style="text-align:right">${total}</td></tr>
            <tr class="muted"><td>Amount Paid</td><td style="text-align:right">${paid}</td></tr>
            <tr class="muted"><td>Change</td><td style="text-align:right">${change}</td></tr>
        </table>
        <p style="margin-top:20px; font-weight:bold; color:green">✔ PAYMENT CONFIRMED</p>
        <p style="font-size:9pt; color:#888">Thank you for dining with us!</p>
        </body></html>`;

    const blob = new Blob(['\ufeff', htmlSource], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Receipt_${code.replace(/[\s/]+/g, '_')}.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
});

// --- GCash QR / Barcode Payment ---
function generateGcashQrPayload() {
    const totalAmount = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
    const payload = `QUICKSERVE|GCASH|${currentUser || 'CASHIER'}|${totalAmount.toFixed(2)}|${Date.now()}`;
    return payload;
}

function renderGcashPaymentQr() {
    const qrImage = document.getElementById('gcash-payment-qr');
    const amountLabel = document.getElementById('gcash-payment-amount');
    if (!qrImage || !amountLabel) return;

    const totalAmount = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
    const formattedAmount = `₱${totalAmount.toFixed(2)}`;
    amountLabel.innerText = `QR / Barcode payment for ${formattedAmount}`;

    const payload = generateGcashQrPayload();
    const encodedPayload = encodeURIComponent(payload);
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodedPayload}`;

    qrImage.src = qrUrl;
    qrImage.alt = `GCash QR / Barcode payment for ${formattedAmount}`;
}

function attachGcashPaymentHandlers() {
    const paymentMethods = document.querySelectorAll('.pay-method');
    paymentMethods.forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.pay-method').forEach(b => b.classList.remove('active'));
            e.currentTarget.classList.add('active');
            currentPaymentMethod = e.currentTarget.dataset.method;

            document.getElementById('cash-input-section').classList.add('hidden');
            document.getElementById('gcash-input-section').classList.add('hidden');

            if (currentPaymentMethod === 'cash') {
                document.getElementById('cash-input-section').classList.remove('hidden');
            } else if (currentPaymentMethod === 'gcash') {
                document.getElementById('gcash-input-section').classList.remove('hidden');
                renderGcashPaymentQr();
            }
        });
    });

    document.getElementById('gcash-generate-btn')?.addEventListener('click', () => {
        renderGcashPaymentQr();
        showToast('GCash QR / Barcode generated.', 'success');
    });

    document.getElementById('gcash-scan-btn')?.addEventListener('click', () => {
        const scanModal = document.getElementById('gcash-scan-modal');
        scanModal?.classList.remove('hidden');
        resetGcashScanUi();
        startGcashCameraScanner();
    });

    document.getElementById('gcash-payment-received-btn')?.addEventListener('click', () => {
        gcashPaymentReceived = true;
        const confirmationText = document.getElementById('gcash-payment-confirmation-text');
        confirmationText?.classList.remove('hidden');
        showToast('Payment received. You can now confirm the sale.', 'success');
    });

    document.getElementById('close-gcash-scan-btn')?.addEventListener('click', async () => {
        await stopGcashCameraScanner();
        document.getElementById('gcash-scan-modal')?.classList.add('hidden');
        resetGcashScanUi();
    });

    document.getElementById('gcash-start-camera-btn')?.addEventListener('click', () => {
        startGcashCameraScanner();
    });

    document.getElementById('gcash-stop-camera-btn')?.addEventListener('click', async () => {
        await stopGcashCameraScanner();
        document.getElementById('gcash-scan-modal')?.classList.add('hidden');
        resetGcashScanUi();
    });
}

function resetGcashScanUi() {
    gcashPaymentReceived = false;
    const scanStatus = document.getElementById('gcash-scan-status');
    const scanResult = document.getElementById('gcash-scan-result');
    const confirmation = document.getElementById('gcash-payment-confirmation');
    const confirmationText = document.getElementById('gcash-payment-confirmation-text');

    confirmation?.classList.add('hidden');
    confirmationText?.classList.add('hidden');
    scanStatus?.classList.add('hidden');
    scanStatus && (scanStatus.innerText = 'Waiting for QR/Barcode...');
    scanResult && (scanResult.innerText = 'Camera is ready when you are.');
}

async function stopGcashCameraScanner() {
    if (!gcashCameraScanner) return;

    try {
        await gcashCameraScanner.stop();
    } catch (err) {
        console.log('[GCASH SCAN] Camera stop skipped:', err);
    }

    try {
        await gcashCameraScanner.clear();
    } catch (err) {
        console.log('[GCASH SCAN] Camera clear skipped:', err);
    }

    gcashCameraScanner = null;
}

async function startGcashCameraScanner() {
    if (!window.Html5Qrcode) {
        showToast('Camera scanner is unavailable in this browser.', 'error');
        return;
    }

    if (!gcashCameraScanner) {
        gcashCameraScanner = new window.Html5Qrcode('gcash-reader');
    }

    const scanStatus = document.getElementById('gcash-scan-status');
    if (scanStatus) {
        scanStatus.classList.remove('hidden');
        scanStatus.innerText = 'Scanning for QR/Barcode...';
    }

    try {
        await gcashCameraScanner.start(
            { facingMode: 'environment' },
            { fps: 10, qrbox: { width: 250, height: 250 } },
            (decodedText) => {
                const scanResult = document.getElementById('gcash-scan-result');
                if (scanResult) {
                    scanResult.innerText = `Scanned code: ${decodedText}`;
                }

                gcashPaymentReceived = true;
                const confirmation = document.getElementById('gcash-payment-confirmation');
                const confirmationText = document.getElementById('gcash-payment-confirmation-text');
                confirmation?.classList.remove('hidden');
                confirmationText?.classList.remove('hidden');

                showToast('Customer QR/Barcode scanned successfully! Payment received.', 'success');
                document.getElementById('gcash-scan-modal')?.classList.add('hidden');
                stopGcashCameraScanner();
            },
            () => {
                // Ignore frame-level scan errors while trying to detect a QR code.
            }
        );
    } catch (error) {
        console.error('[GCASH SCAN] Camera failed to start:', error);
        if (scanStatus) {
            scanStatus.innerText = 'Unable to start camera. Please allow camera access.';
        }
        showToast('Unable to start the camera. Please allow camera access.', 'error');
    }
}

// --- TOAST NOTIFICATIONS ---
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const icon = type === 'success' ? 'check-circle' : type === 'error' ? 'warning-circle' : 'info';

    toast.innerHTML = `
        <i class="ph ph-${icon}"></i>
        <span>${message}</span>
    `;

    container.appendChild(toast);

    // Remove after 3 seconds
    setTimeout(() => {
        toast.classList.add('fade-out');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// --- ABOUT MODAL ---
const aboutModal = document.getElementById('about-modal');

// Auth screen about button
document.getElementById('about-btn-auth')?.addEventListener('click', (e) => {
    e.preventDefault();
    aboutModal.classList.remove('hidden');
});

// Close about modal
document.getElementById('close-about-btn')?.addEventListener('click', () => {
    aboutModal.classList.add('hidden');
});

// --- SCROLL TO MENU ---
document.getElementById('scroll-to-menu')?.addEventListener('click', () => {
    document.getElementById('menu-area').scrollIntoView({ behavior: 'smooth' });
});

// --- SETTINGS MODAL & THEME ---
const settingsModal = document.getElementById('settings-modal');

document.getElementById('settings-btn-pos')?.addEventListener('click', () => {
    document.getElementById('settings-username').innerText = currentUser || "User";
    settingsModal.classList.remove('hidden');
});

document.getElementById('close-settings-btn')?.addEventListener('click', () => {
    settingsModal.classList.add('hidden');
});

function applyTheme(theme) {
    if (theme === 'light') {
        document.body.classList.add('light-mode');
        document.getElementById('theme-light')?.classList.add('active');
        document.getElementById('theme-dark')?.classList.remove('active');
    } else {
        document.body.classList.remove('light-mode');
        document.getElementById('theme-dark')?.classList.add('active');
        document.getElementById('theme-light')?.classList.remove('active');
    }
    localStorage.setItem('qs_theme', theme);
}

// Load saved theme
const savedTheme = localStorage.getItem('qs_theme') || 'dark';
applyTheme(savedTheme);

document.getElementById('theme-dark')?.addEventListener('click', () => applyTheme('dark'));
document.getElementById('theme-light')?.addEventListener('click', () => applyTheme('light'));

// --- MAIN NAV LOGIC ---
document.getElementById('nav-home-btn')?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
});

document.getElementById('nav-about-btn')?.addEventListener('click', () => {
    document.getElementById('about-modal').classList.remove('hidden');
});

// --- ADMIN DASHBOARD LOGIC ---
document.getElementById('nav-admin-btn')?.addEventListener('click', () => {
    document.getElementById('pos-section').classList.add('hidden');
    document.getElementById('admin-section').classList.remove('hidden');
    updateAdminDashboard();
});

document.getElementById('admin-back-btn')?.addEventListener('click', () => {
    document.getElementById('admin-section').classList.add('hidden');
    document.getElementById('pos-section').classList.remove('hidden');
});

function updateAdminDashboard() {
    const transactions = JSON.parse(localStorage.getItem('qs_transactions')) || [];

    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfWeek = new Date(startOfDay - now.getDay() * 86400000).getTime();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const startOfYear = new Date(now.getFullYear(), 0, 1).getTime();

    let dailyIncome = 0, weeklyIncome = 0, monthlyIncome = 0, yearlyIncome = 0;

    transactions.forEach(t => {
        const tDate = new Date(t.date).getTime();
        const amount = t.total || 0;

        if (tDate >= startOfDay) dailyIncome += amount;
        if (tDate >= startOfWeek) weeklyIncome += amount;
        if (tDate >= startOfMonth) monthlyIncome += amount;
        if (tDate >= startOfYear) yearlyIncome += amount;
    });

    // Assume Salary is 20% of Income
    const calcSalary = (income) => income * 0.20;

    document.getElementById('daily-income').innerText = `₱${dailyIncome.toFixed(2)}`;
    document.getElementById('daily-salary').innerText = `₱${calcSalary(dailyIncome).toFixed(2)}`;

    document.getElementById('weekly-income').innerText = `₱${weeklyIncome.toFixed(2)}`;
    document.getElementById('weekly-salary').innerText = `₱${calcSalary(weeklyIncome).toFixed(2)}`;

    document.getElementById('monthly-income').innerText = `₱${monthlyIncome.toFixed(2)}`;
    document.getElementById('monthly-salary').innerText = `₱${calcSalary(monthlyIncome).toFixed(2)}`;

    document.getElementById('yearly-income').innerText = `₱${yearlyIncome.toFixed(2)}`;
    document.getElementById('yearly-salary').innerText = `₱${calcSalary(yearlyIncome).toFixed(2)}`;

    // Recent Transactions
    const tbody = document.getElementById('admin-transactions');
    const noTxMsg = document.getElementById('no-transactions-msg');

    tbody.innerHTML = '';

    if (transactions.length === 0) {
        noTxMsg.style.display = 'block';
    } else {
        noTxMsg.style.display = 'none';
        // Get last 10 transactions, reversed
        const recent = transactions.slice(-10).reverse();

        recent.forEach(t => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${new Date(t.date).toLocaleDateString()} ${new Date(t.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
                <td style="text-transform: capitalize;">${t.method}</td>
                <td class="text-success" style="font-weight: 600;">₱${t.total.toFixed(2)}</td>
            `;
            tbody.appendChild(tr);
        });
    }

    // Load AI Insights & Peak Hours Analytics
    loadAIInsights();
}

// --- AI ANALYTICS & SMART PRICING LOGIC ---
let currentAIInsightsData = null;

async function loadAIInsights() {
    const summaryText = document.getElementById('ai-insight-summary-text');
    const bestSellersList = document.getElementById('ai-best-sellers-list');
    const peakHoursContainer = document.getElementById('ai-peak-hours-container');

    try {
        const res = await fetch(`${API_URL}?action=get_ai_insights`);
        const data = await res.json();
        if (data.status === 'success') {
            currentAIInsightsData = data;

            // 1. AI Summary Banner
            if (summaryText && data.ai_recommendation) {
                summaryText.innerText = data.ai_recommendation.insight_summary;
            }

            // 2. Best Sellers
            if (bestSellersList) {
                bestSellersList.innerHTML = '';
                if (data.best_sellers && data.best_sellers.length > 0) {
                    data.best_sellers.forEach((item, index) => {
                        const rankClass = index === 0 ? 'top-1' : index === 1 ? 'top-2' : index === 2 ? 'top-3' : '';
                        const div = document.createElement('div');
                        div.className = 'best-seller-item';
                        div.innerHTML = `
                            <div style="display: flex; align-items: center; gap: 10px;">
                                <div class="rank-badge ${rankClass}">#${index + 1}</div>
                                <div>
                                    <div style="font-weight: 600;">${item.name}</div>
                                    <div style="font-size: 0.75rem; color: var(--text-muted);">${item.count} units sold (${item.share}% share)</div>
                                </div>
                            </div>
                            <div style="font-weight: 700; color: #10b981;">₱${parseFloat(item.revenue).toFixed(2)}</div>
                        `;
                        bestSellersList.appendChild(div);
                    });
                } else {
                    bestSellersList.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem;">No best sellers recorded yet.</p>';
                }
            }

            // 3. Peak Hours
            if (peakHoursContainer) {
                peakHoursContainer.innerHTML = '';
                if (data.peak_hours) {
                    const maxOrders = Math.max(...data.peak_hours.map(h => h.orders), 1);
                    data.peak_hours.forEach(h => {
                        const widthPercent = (h.orders / maxOrders) * 100;
                        const row = document.createElement('div');
                        row.className = 'peak-hour-row';
                        row.innerHTML = `
                            <span class="peak-hour-label">${h.label}</span>
                            <div class="peak-hour-bar-bg">
                                <div class="peak-hour-bar-fill" style="width: ${h.orders > 0 ? Math.max(widthPercent, 10) : 0}%;"></div>
                            </div>
                            <span style="font-size: 0.8rem; color: ${h.orders > 0 ? '#f59e0b' : 'var(--text-muted)'}; font-weight: ${h.orders > 0 ? '600' : '400'}; min-width: 75px; text-align: right;">
                                ${h.orders > 0 ? `${h.orders} orders` : '0'}
                            </span>
                        `;
                        peakHoursContainer.appendChild(row);
                    });
                }
            }
        }
    } catch (err) {
        console.error("Error loading AI insights:", err);
        if (summaryText) summaryText.innerText = "AI insights ready. Complete sales transactions to populate real-time best seller analytics.";
    }
}

// Preset button handlers
document.querySelectorAll('.btn-preset').forEach(btn => {
    btn.addEventListener('click', (e) => {
        document.querySelectorAll('.btn-preset').forEach(b => {
            b.classList.remove('active');
            b.style.borderColor = 'var(--border-color)';
            b.style.background = 'rgba(255,255,255,0.05)';
            b.style.color = 'var(--text-color)';
        });
        const target = e.currentTarget;
        target.classList.add('active');
        target.style.borderColor = '#f59e0b';
        target.style.background = 'rgba(245, 158, 11, 0.2)';
        target.style.color = '#f59e0b';

        const percent = target.getAttribute('data-percent');
        const input = document.getElementById('custom-percentage-input');
        if (input) input.value = percent;
    });
});

// Apply Percentage Handler
document.getElementById('apply-percentage-btn')?.addEventListener('click', async () => {
    const input = document.getElementById('custom-percentage-input');
    const percentVal = parseFloat(input ? input.value : 0) || 0;
    const statusMsg = document.getElementById('percentage-applied-status');

    try {
        const res = await fetch(`${API_URL}?action=apply_percentage_markup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ percentage: percentVal })
        });
        const data = await res.json();

        if (data.status === 'success') {
            await renderMenu(); // Refresh live menu grid in POS
            showToast(data.message, 'success');

            if (statusMsg) {
                statusMsg.style.display = 'block';
                statusMsg.style.background = 'rgba(16, 185, 129, 0.15)';
                statusMsg.style.border = '1px solid rgba(16, 185, 129, 0.3)';
                statusMsg.style.color = '#10b981';
                statusMsg.innerHTML = `<i class="ph ph-check-circle"></i> ${data.message}`;
            }
        } else {
            showToast('Failed to update percentage pricing', 'error');
        }
    } catch (err) {
        console.error('Error applying percentage markup:', err);
        showToast('Server error applying percentage pricing', 'error');
    }
});

// Refresh AI Analysis Button
document.getElementById('refresh-ai-btn')?.addEventListener('click', () => {
    loadAIInsights();
    showToast('AI Sales Analytics Refreshed!', 'info');
});

// Ask AI Assistant Handler
document.getElementById('ai-query-send-btn')?.addEventListener('click', handleAIQuery);
document.getElementById('ai-query-input')?.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleAIQuery();
});

function handleAIQuery() {
    const input = document.getElementById('ai-query-input');
    const responseBox = document.getElementById('ai-assistant-response');
    if (!input || !responseBox) return;

    const query = input.value.trim().toLowerCase();
    if (!query) return;

    responseBox.style.display = 'block';
    responseBox.innerHTML = '<i class="ph ph-spinner spinner"></i> Thinking...';

    setTimeout(() => {
        let answer = "";
        const data = currentAIInsightsData;
        const topSeller = data && data.ai_recommendation ? data.ai_recommendation.top_seller : 'Chicken';
        const peakWindow = data && data.ai_recommendation ? data.ai_recommendation.peak_time_window : '6:00 PM - 8:00 PM';
        const totalRevenue = data ? data.total_revenue : 0;
        const totalOrders = data ? data.total_orders : 0;

        if (query.includes('best seller') || query.includes('top') || query.includes('item') || query.includes('popular')) {
            answer = `🏆 <strong>Best Seller Insight:</strong> Your top performing item is <strong>${topSeller}</strong>! It generates the highest transaction revenue and volume.`;
        } else if (query.includes('peak') || query.includes('hour') || query.includes('time') || query.includes('busy')) {
            answer = `⏰ <strong>Peak Hours Insight:</strong> Highest customer traffic occurs during <strong>${peakWindow}</strong>. Consider applying a +10% peak surge pricing during these hours.`;
        } else if (query.includes('price') || query.includes('surge') || query.includes('percent') || query.includes('boost') || query.includes('change')) {
            answer = `💡 <strong>Dynamic Pricing Recommendation:</strong> Applying a <strong>+10% percentage markup</strong> during peak hours will boost revenue without impacting customer order volume. Click <em>"Apply AI Percentage to Menu"</em> above to activate!`;
        } else if (query.includes('revenue') || query.includes('sales') || query.includes('total') || query.includes('income')) {
            answer = `📊 <strong>Revenue Analytics:</strong> Total recorded system sales stand at <strong>₱${parseFloat(totalRevenue).toFixed(2)}</strong> across ${totalOrders} orders.`;
        } else {
            answer = `🤖 <strong>AI Assistant:</strong> Based on current POS analytics, <strong>${topSeller}</strong> is your top item and peak volume is around <strong>${peakWindow}</strong>. We recommend a <strong>+10% percentage surge</strong> for maximum margin!`;
        }

        responseBox.innerHTML = `
            <div style="display: flex; align-items: flex-start; gap: 8px;">
                <i class="ph ph-robot" style="font-size: 1.2rem; color: #f59e0b; margin-top: 2px;"></i>
                <div>${answer}</div>
            </div>
        `;
    }, 400);
}

