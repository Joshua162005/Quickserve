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
let isGuestOrder = false;
let guestTableNumber = '';
let guestReturnToPOS = false;

// --- API CONFIG ---
const API_URL = 'api.php';

// Initialization
document.addEventListener('DOMContentLoaded', async () => {
    console.log('[INIT] Starting QuickServe POS System...');
    checkAuthStatus();
    renderMenu();
    attachGcashPaymentHandlers();
    console.log('[INIT] System ready');
});

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./service-worker.js').catch((error) => {
            console.error('QuickServe offline shell could not be registered:', error);
        });
    });
}

const authSection = document.getElementById('auth-section');
const posSection = document.getElementById('pos-section');
const loginForm = document.getElementById('login-form');
const adminLoginPanel = document.getElementById('admin-login-panel');
const adminPortalBtn = document.getElementById('admin-portal-btn');
const registerForm = document.getElementById('register-form');

const menuGrid = document.getElementById('menu-grid');
const customerMenuGrid = document.getElementById('customer-menu-grid');

function getActiveCartView() {
    if (isGuestOrder) {
        return {
            items: document.getElementById('customer-cart-items'),
            empty: document.getElementById('customer-empty-cart'),
            count: document.getElementById('customer-item-count'),
            subtotal: document.getElementById('customer-subtotal'),
            total: document.getElementById('customer-grand-total'),
            checkout: document.getElementById('customer-checkout-btn')
        };
    }
    return {
        items: document.getElementById('cart-items'),
        empty: document.getElementById('empty-cart'),
        count: document.getElementById('item-count'),
        subtotal: document.getElementById('subtotal'),
        total: document.getElementById('grand-total'),
        checkout: document.getElementById('checkout-btn')
    };
}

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

        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }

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
            showToast(data.message || "Invalid credentials!", "error");
        }
    } catch (err) {
        console.error('Admin login error:', err);
        showToast("Server error. Please run the app with PHP and use Admin / 123.", "error");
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

if (adminPortalBtn) {
    adminPortalBtn.addEventListener('click', () => {
        if (adminLoginPanel) {
            adminLoginPanel.classList.remove('hidden');
        }
        const usernameInput = document.getElementById('login-username');
        if (usernameInput) {
            setTimeout(() => usernameInput.focus(), 100);
        }
    });
}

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
    document.getElementById('customer-section').classList.add('hidden');
    if (adminLoginPanel) {
        adminLoginPanel.classList.add('hidden');
    }
    if (loginForm) {
        loginForm.reset();
    }
    authSection.classList.remove('hidden');
    const navBadge = document.getElementById('nav-alert-count');
    if (navBadge) {
        navBadge.classList.add('hidden');
    }
}

function showPOS() {
    isGuestOrder = false;
    authSection.classList.add('hidden');
    document.getElementById('customer-section').classList.add('hidden');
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

    renderAdminNotifications();
}

function showCustomerOrdering() {
    guestReturnToPOS = Boolean(currentUser);
    isGuestOrder = true;
    guestTableNumber = '';
    cart = [];
    document.getElementById('customer-table-number').value = '';
    authSection.classList.add('hidden');
    posSection.classList.add('hidden');
    document.getElementById('admin-section').classList.add('hidden');
    document.getElementById('customer-section').classList.remove('hidden');
    updateCartUI();
    renderMenu();
}

document.getElementById('customer-order-btn').addEventListener('click', showCustomerOrdering);
document.getElementById('customer-exit-btn').addEventListener('click', () => {
    isGuestOrder = false;
    cart = [];
    updateCartUI();
    if (guestReturnToPOS) {
        showPOS();
    } else {
        showAuth();
    }
});
document.getElementById('nav-customer-btn').addEventListener('click', showCustomerOrdering);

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

    [menuGrid, customerMenuGrid].filter(Boolean).forEach(grid => {
        grid.innerHTML = '';
        products.forEach(product => {
            const itemEl = document.createElement('div');
            itemEl.className = 'menu-item';
            itemEl.onclick = () => addToCart(product);
            const imagePath = product.image || PRODUCT_IMAGE_MAP[product.name] || `./Images/${product.name}.jpg`;
            const imageHTML = `<img src="${imagePath}" alt="${product.name}" class="item-image" onerror="this.style.visibility='hidden';">`;
            itemEl.innerHTML = `
                ${imageHTML}
                <span class="item-name">${product.name}</span>
                <span class="item-price">₱${product.price.toFixed(2)}</span>
            `;
            grid.appendChild(itemEl);
        });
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
    const checkout = getActiveCartView().checkout;
    checkout.style.transform = 'scale(1.05)';
    setTimeout(() => checkout.style.transform = 'scale(1)', 200);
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
    const { items: cartItemsContainer, empty: emptyCartView, count: itemCountText, subtotal: subtotalText, total: grandTotalText, checkout: checkoutBtn } = getActiveCartView();
    const totalItems = cart.reduce((sum, item) => sum + item.qty, 0);
    const totalAmount = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);

    console.log('Updating cart UI. Cart length:', cart.length, 'Total items:', totalItems);

    itemCountText.innerText = `${totalItems} Items`;
    subtotalText.innerText = `₱${totalAmount.toFixed(2)}`;
    grandTotalText.innerText = `₱${totalAmount.toFixed(2)}`;

    if (cart.length === 0) {
        emptyCartView.style.display = 'flex';
        Array.from(cartItemsContainer.children).forEach(child => {
            if (child !== emptyCartView) child.remove();
        });
        checkoutBtn.disabled = true;
        console.log('Cart is empty, button disabled');
    } else {
        emptyCartView.style.display = 'none';
        checkoutBtn.disabled = false;
        console.log('Cart has items, button enabled');

        // Remove existing cart items before re-rendering
        Array.from(cartItemsContainer.children).forEach(child => {
            if (child !== emptyCartView) child.remove();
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
function openCheckout() {
    if (isGuestOrder) {
        const tableInput = document.getElementById('customer-table-number');
        const tableNumber = tableInput.value.trim();
        if (!tableNumber || !Number.isInteger(Number(tableNumber)) || Number(tableNumber) < 1) {
            tableInput.setCustomValidity('Enter a valid table number.');
            tableInput.reportValidity();
            return;
        }
        tableInput.setCustomValidity('');
        guestTableNumber = tableNumber;
    }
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
    document.getElementById('gcash-input-section').classList.add('hidden');
    document.getElementById('gcash-demo-notice').classList.add('hidden');

    checkoutModal.classList.remove('hidden');
    console.log('Modal should now be visible');
    resetPaymentUI();
}

document.querySelectorAll('.checkout-trigger').forEach(button => {
    button.addEventListener('click', openCheckout);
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
        user_id: isGuestOrder ? null : currentUserId,
        table_number: isGuestOrder ? guestTableNumber : null,
        transaction_code: transactionCode,
        date: now.toISOString(),
        total: total,
        method: currentPaymentMethod,
        items: cart.map(i => ({ name: i.name, qty: i.qty, price: i.price })),
        payment_confirmed: false
    };

    if (isGuestOrder) {
        addAdminNotification({
            id: transactionCode,
            table_number: guestTableNumber,
            total: total,
            method: currentPaymentMethod,
            items: cart.map(i => ({ name: i.name, qty: i.qty, price: i.price })),
            status: 'pending',
            created_at: now.toISOString()
        });
    }

    const receiptTable = document.getElementById('receipt-table-number');
    receiptTable.innerText = isGuestOrder ? `Table ${guestTableNumber}` : '';
    receiptTable.classList.toggle('hidden', !isGuestOrder);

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

document.getElementById('print-receipt-btn')?.addEventListener('click', () => {
    window.print();
});

document.getElementById('close-receipt-btn')?.addEventListener('click', () => {
    receiptModal.classList.add('hidden');
});

// --- GCash QR / Barcode Payment ---
function generateGcashQrPayload() {
    const totalAmount = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
    const tableLabel = isGuestOrder ? `|TABLE ${guestTableNumber}` : '';
    const payload = `QUICKSERVE|GCASH${tableLabel}|${isGuestOrder ? 'CUSTOMER' : (currentUser || 'CASHIER')}|${totalAmount.toFixed(2)}|${Date.now()}`;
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
            document.getElementById('gcash-demo-notice').classList.toggle('hidden', currentPaymentMethod !== 'gcash');
            document.getElementById('gcash-scan-btn').classList.toggle('hidden', isGuestOrder);
            document.getElementById('gcash-generate-btn').classList.toggle('hidden', isGuestOrder);
            document.getElementById('gcash-payment-received-btn').innerHTML = isGuestOrder
                ? '<i class="ph ph-check-circle"></i> I have completed payment'
                : '<i class="ph ph-check-circle"></i> Payment Received';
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
const ADMIN_NOTIFICATIONS_KEY = 'qs_admin_notifications';

function getAdminNotifications() {
    try {
        return JSON.parse(localStorage.getItem(ADMIN_NOTIFICATIONS_KEY)) || [];
    } catch (err) {
        return [];
    }
}

function setAdminNotifications(notifications) {
    localStorage.setItem(ADMIN_NOTIFICATIONS_KEY, JSON.stringify(notifications));
}

function addAdminNotification(order) {
    const notifications = getAdminNotifications();
    const entry = {
        id: order.id || `order-${Date.now()}`,
        table_number: order.table_number || 'Walk-in',
        total: Number(order.total || 0),
        method: order.method || 'cash',
        items: Array.isArray(order.items) ? order.items : [],
        status: order.status || 'pending',
        created_at: order.created_at || new Date().toISOString()
    };

    const filtered = notifications.filter(item => item.id !== entry.id);
    filtered.unshift(entry);
    setAdminNotifications(filtered.slice(0, 20));
    renderAdminNotifications();
}

function confirmAdminNotification(id) {
    const notifications = getAdminNotifications();
    const updated = notifications.map(item => {
        if (item.id === id) {
            return { ...item, status: 'confirmed', confirmed_at: new Date().toISOString() };
        }
        return item;
    });

    setAdminNotifications(updated);

    const transactions = JSON.parse(localStorage.getItem('qs_transactions')) || [];
    const transactionIndex = transactions.findIndex(t => t.transaction_code === id || t.transaction_code === String(id));
    if (transactionIndex >= 0) {
        transactions[transactionIndex].payment_confirmed = true;
        localStorage.setItem('qs_transactions', JSON.stringify(transactions));
    }

    showToast('Payment confirmed. Customer order has been received.', 'success');
    updateAdminDashboard();
}

function renderAdminNotifications() {
    const list = document.getElementById('admin-notifications-list');
    const countBadge = document.getElementById('admin-notification-count');
    const navBadge = document.getElementById('nav-alert-count');
    const navList = document.getElementById('nav-alerts-list');
    const navBtn = document.getElementById('nav-alerts-btn');

    const notifications = getAdminNotifications();
    const pendingCount = notifications.filter(item => item.status !== 'confirmed').length;

    if (countBadge) {
        countBadge.innerText = pendingCount;
        countBadge.classList.toggle('hidden', pendingCount === 0);
    }

    if (navBadge) {
        navBadge.innerText = pendingCount;
        navBadge.classList.toggle('hidden', pendingCount === 0);
    }

    if (navBtn) {
        navBtn.classList.remove('hidden');
    }

    if (navList) {
        if (!notifications.length) {
            navList.innerHTML = '<p class="empty-notification">No pending customer orders.</p>';
        } else {
            navList.innerHTML = notifications.map(item => {
                const isConfirmed = item.status === 'confirmed';
                const orderSummary = (item.items || []).map(orderItem => `${orderItem.name || 'Item'} x${orderItem.qty || 1}`).join(', ') || 'No items listed';
                return `
                    <div class="nav-alert-item ${isConfirmed ? 'confirmed' : 'pending'}">
                        <strong>Table ${item.table_number}</strong>
                        <p>${orderSummary}</p>
                        <div class="nav-alert-meta">
                            <span>₱${Number(item.total || 0).toFixed(2)}</span>
                            <span>${(item.method || 'cash').toUpperCase()}</span>
                        </div>
                        <button class="btn btn-primary admin-confirm-btn" data-id="${item.id}" ${isConfirmed ? 'disabled' : ''}>
                            ${isConfirmed ? 'Payment Confirmed' : 'Confirm Payment'}
                        </button>
                    </div>
                `;
            }).join('');

            navList.querySelectorAll('.admin-confirm-btn').forEach(btn => {
                btn.addEventListener('click', () => confirmAdminNotification(btn.dataset.id));
            });
        }
    }

    if (!list) return;

    if (!notifications.length) {
        list.innerHTML = '<p class="empty-notification">No pending customer orders.</p>';
        return;
    }

    list.innerHTML = notifications.map(item => {
        const orderSummary = (item.items || []).map(orderItem => `${orderItem.name || 'Item'} x${orderItem.qty || 1}`).join(', ') || 'No items listed';
        const isConfirmed = item.status === 'confirmed';

        return `
            <div class="admin-notification-item ${isConfirmed ? 'confirmed' : 'pending'}">
                <div class="admin-notification-header">
                    <div>
                        <strong>Table ${item.table_number}</strong>
                        <span>${new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <span class="admin-notification-status ${isConfirmed ? 'confirmed' : 'pending'}">${isConfirmed ? 'Confirmed' : 'Pending'}</span>
                </div>
                <p>${orderSummary}</p>
                <div class="admin-notification-meta">
                    <span>₱${Number(item.total || 0).toFixed(2)}</span>
                    <span>${(item.method || 'cash').toUpperCase()}</span>
                </div>
                <button class="btn btn-primary admin-confirm-btn" data-id="${item.id}" ${isConfirmed ? 'disabled' : ''}>
                    ${isConfirmed ? 'Payment Confirmed' : 'Confirm Payment'}
                </button>
            </div>
        `;
    }).join('');

    list.querySelectorAll('.admin-confirm-btn').forEach(btn => {
        btn.addEventListener('click', () => confirmAdminNotification(btn.dataset.id));
    });
}

document.getElementById('nav-alerts-btn')?.addEventListener('click', () => {
    const panel = document.getElementById('nav-alerts-panel');
    if (panel) {
        panel.classList.toggle('hidden');
    }
});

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

    renderAdminNotifications();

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
            const orderText = Array.isArray(t.items) && t.items.length
                ? t.items.map(item => `${item.name || 'Item'} x${item.qty || item.quantity || 1}`).join(', ')
                : 'No items';
            const tableText = t.table_number ? `Table ${t.table_number}` : 'Walk-in';
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${new Date(t.date).toLocaleDateString()} ${new Date(t.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
                <td>${tableText}</td>
                <td style="max-width: 240px; white-space: normal;">${orderText}</td>
                <td style="text-transform: capitalize;">${t.method}</td>
                <td class="text-success" style="font-weight: 600;">₱${Number(t.total || 0).toFixed(2)}</td>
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

