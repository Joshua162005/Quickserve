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
let activeCustomerOrderId = sessionStorage.getItem('qs_active_customer_order_id') || '';
let customerOrderSyncErrorLogged = false;
let customerOrderSyncInProgress = false;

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
const chatWidget = document.getElementById('chat-widget');
const chatPanel = document.getElementById('chat-panel');
const chatLauncher = document.getElementById('chat-launcher');
const chatMessagesView = document.getElementById('chat-messages');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const chatSendButton = document.getElementById('chat-send-btn');
const chatSuggestions = document.getElementById('chat-suggestions');
let chatPortal = null;
let chatHistory = [];
let chatIsBusy = false;
let chatTurnId = 0;
let chatRequestController = null;

function appendChatMessage(role, content, extraClass = '') {
    if (!chatMessagesView) return null;
    const message = document.createElement('div');
    message.className = `chat-message chat-message-${role}${extraClass ? ` ${extraClass}` : ''}`;
    message.textContent = content;
    chatMessagesView.appendChild(message);
    chatMessagesView.scrollTop = chatMessagesView.scrollHeight;
    return message;
}

function resetChatConversation(portal = chatPortal) {
    chatTurnId += 1;
    chatRequestController?.abort();
    chatRequestController = null;
    setChatBusy(false);
    chatHistory = [];
    if (chatMessagesView) {
        chatMessagesView.innerHTML = '';
    }
    if (chatSuggestions) {
        chatSuggestions.classList.remove('hidden');
    }
    if (portal) {
        appendChatMessage('assistant', 'Hi! I’m your friendly QuickServe assistant. Ask me about the menu, business, or anything else in English.');
    }
}

function setChatPortal(portal) {
    if (portal === chatPortal) return;
    chatPortal = portal;
    resetChatConversation(portal);
    if (!portal && chatPanel) {
        chatPanel.classList.add('hidden');
        chatLauncher?.setAttribute('aria-expanded', 'false');
    }
}

function updateChatAvailability() {
    if (!chatWidget) return;
    const customerIsOpen = isGuestOrder && !document.getElementById('customer-section')?.classList.contains('hidden');
    const adminIsOpen = Boolean(currentUser) && (
        !posSection?.classList.contains('hidden') ||
        !document.getElementById('admin-section')?.classList.contains('hidden')
    );
    const isAvailable = customerIsOpen || adminIsOpen;
    chatWidget.classList.toggle('hidden', !isAvailable);
    if (!isAvailable && chatPanel) {
        chatPanel.classList.add('hidden');
        chatLauncher?.setAttribute('aria-expanded', 'false');
    }
}

function setChatBusy(isBusy) {
    chatIsBusy = isBusy;
    if (chatSendButton) {
        chatSendButton.disabled = isBusy;
        chatSendButton.setAttribute('aria-label', isBusy ? 'Sending message' : 'Send message');
    }
}

async function sendChatMessage(rawMessage) {
    const message = rawMessage.trim();
    if (!message || chatIsBusy || !chatPortal) return;

    appendChatMessage('user', message);
    chatHistory.push({ role: 'user', content: message });
    if (chatSuggestions) {
        chatSuggestions.classList.add('hidden');
    }
    if (chatInput) {
        chatInput.value = '';
        chatInput.style.height = 'auto';
    }
    setChatBusy(true);
    const requestTurnId = chatTurnId;
    chatRequestController = new AbortController();
    const typingIndicator = appendChatMessage('assistant', 'Thinking…', 'chat-message-typing');
    let failureMessage = 'I couldn’t reach the chat service. Please try again in a moment.';

    try {
        const response = await fetch(`${API_URL}?action=chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ messages: chatHistory.slice(-12), portal: chatPortal }),
            signal: chatRequestController.signal
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || data.status !== 'success' || typeof data.reply !== 'string') {
            failureMessage = data?.message || 'I couldn’t send that just now. Please try again.';
            throw new Error(failureMessage);
        }
        if (requestTurnId !== chatTurnId) return;
        typingIndicator?.remove();
        chatHistory.push({ role: 'assistant', content: data.reply });
        appendChatMessage('assistant', data.reply);
    } catch (error) {
        if (requestTurnId !== chatTurnId) return;
        typingIndicator?.remove();
        chatHistory.pop();
        appendChatMessage('assistant', failureMessage, 'chat-message-error');
    } finally {
        if (requestTurnId === chatTurnId) {
            chatRequestController = null;
            setChatBusy(false);
            if (chatPanel && !chatPanel.classList.contains('hidden')) {
                chatInput?.focus();
            }
        }
    }
}

chatLauncher?.addEventListener('click', () => {
    const isOpening = chatPanel?.classList.contains('hidden');
    chatPanel?.classList.toggle('hidden', !isOpening);
    chatLauncher.setAttribute('aria-expanded', String(Boolean(isOpening)));
    if (isOpening) {
        setTimeout(() => chatInput?.focus(), 50);
    }
});

document.getElementById('chat-close-btn')?.addEventListener('click', () => {
    chatPanel?.classList.add('hidden');
    chatLauncher?.setAttribute('aria-expanded', 'false');
    chatLauncher?.focus();
});

document.getElementById('chat-clear-btn')?.addEventListener('click', () => {
    if (chatIsBusy) return;
    resetChatConversation();
    chatInput?.focus();
});

chatForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    sendChatMessage(chatInput?.value || '');
});

chatInput?.addEventListener('input', () => {
    chatInput.style.height = 'auto';
    chatInput.style.height = `${Math.min(chatInput.scrollHeight, 120)}px`;
});

chatInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        chatForm?.requestSubmit();
    }
});

chatSuggestions?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-message]');
    if (button) {
        sendChatMessage(button.dataset.message || '');
    }
});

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
    setChatPortal(null);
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
    updateChatAvailability();
}

function showPOS() {
    isGuestOrder = false;
    setChatPortal('admin');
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
    updateChatAvailability();
}

function showCustomerOrdering() {
    guestReturnToPOS = Boolean(currentUser);
    isGuestOrder = true;
    setChatPortal('customer');
    cart = [];
    activeCustomerOrderId = sessionStorage.getItem('qs_active_customer_order_id') || '';
    const activeOrder = getAdminNotifications().find(order => order.id === activeCustomerOrderId);
    if (activeCustomerOrderId) {
        renderCustomerOrderConfirmation(activeOrder || {
            id: activeCustomerOrderId,
            table_number: sessionStorage.getItem('qs_active_customer_table') || '',
            total: 0,
            status: 'pending'
        });
    } else {
        guestTableNumber = '';
        document.getElementById('customer-table-number').value = '';
        document.getElementById('customer-cover').classList.remove('hidden');
        document.getElementById('customer-order-content').classList.add('hidden');
        document.getElementById('customer-order-confirmation').classList.add('hidden');
        document.querySelector('.customer-pos-layout').classList.remove('hidden');
    }
    authSection.classList.add('hidden');
    posSection.classList.add('hidden');
    document.getElementById('admin-section').classList.add('hidden');
    document.getElementById('customer-section').classList.remove('hidden');
    updateCartUI();
    renderMenu();
    if (activeCustomerOrderId) {
        syncCustomerOrdersFromServer();
    }
    updateChatAvailability();
}

document.getElementById('customer-order-btn').addEventListener('click', showCustomerOrdering);
document.getElementById('customer-start-order-btn').addEventListener('click', () => {
    document.getElementById('customer-cover').classList.add('hidden');
    document.getElementById('customer-order-content').classList.remove('hidden');
    document.getElementById('customer-table-number').focus();
});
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
    if (isGuestOrder) {
        document.getElementById('customer-order-confirmation').classList.add('hidden');
    }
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
        submitCustomerOrder();
        return;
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

async function submitCustomerOrder() {
    const tableInput = document.getElementById('customer-table-number');
    const submitButton = document.getElementById('customer-checkout-btn');
    const tableNumber = tableInput.value.trim();
    if (!tableNumber || !Number.isInteger(Number(tableNumber)) || Number(tableNumber) < 1) {
        tableInput.setCustomValidity('Enter a valid table number.');
        tableInput.reportValidity();
        return;
    }
    if (cart.length === 0) return;
    if (window.location.protocol === 'file:') {
        showToast('Open QuickServe with start_quickserve.bat before submitting an order.', 'error');
        return;
    }

    tableInput.setCustomValidity('');
    submitButton.disabled = true;
    try {
        const response = await fetch(`${API_URL}?action=create_customer_order`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                table_number: tableNumber,
                items: cart.map(item => ({ id: item.id, qty: item.qty }))
            })
        });
        const result = await response.json();
        if (!response.ok || result.status !== 'success' || !result.order) {
            throw new Error(result.message || `HTTP ${response.status}`);
        }

        const order = result.order;
        guestTableNumber = String(order.table_number);
        activeCustomerOrderId = order.order_code;
        sessionStorage.setItem('qs_active_customer_order_id', activeCustomerOrderId);
        sessionStorage.setItem('qs_active_customer_table', guestTableNumber);

        const notification = {
            ...order,
            id: order.order_code,
            method: 'cash',
            order_type: 'customer_order'
        };
        addAdminNotification(notification);
        renderCustomerOrderConfirmation(notification, false);
        cart = [];
        updateCartUI();
        document.getElementById('customer-order-confirmation').scrollIntoView({ behavior: 'smooth', block: 'center' });
        showToast('Order submitted. Please prepare the exact cash amount.', 'success');
    } catch (error) {
        console.error('Customer order could not be submitted:', error);
        showToast(error.message || 'Unable to submit your order. Please check your connection and try again.', 'error');
    } finally {
        submitButton.disabled = cart.length === 0;
    }
}

function renderCustomerOrderConfirmation(order, notifyOnConfirmation) {
    const orderCode = order.order_code || order.id;
    const tableNumber = String(order.table_number || sessionStorage.getItem('qs_active_customer_table') || '');
    const total = Number(order.total || 0);
    const isConfirmed = order.status === 'confirmed';
    const priorStatus = sessionStorage.getItem('qs_active_customer_order_status');
    const readyAt = order.estimated_ready_at ? new Date(order.estimated_ready_at) : null;

    activeCustomerOrderId = orderCode;
    guestTableNumber = tableNumber;
    sessionStorage.setItem('qs_active_customer_order_id', orderCode);
    sessionStorage.setItem('qs_active_customer_table', tableNumber);
    sessionStorage.setItem('qs_active_customer_order_status', order.status || 'pending');

    document.getElementById('customer-table-number').value = tableNumber;
    document.getElementById('customer-cover').classList.add('hidden');
    document.getElementById('customer-order-content').classList.remove('hidden');
    document.getElementById('customer-order-confirmation').classList.remove('hidden');
    document.querySelector('.customer-pos-layout').classList.add('hidden');
    document.querySelector('#customer-order-confirmation h2').innerText = isConfirmed ? 'Order confirmed' : 'Order submitted';
    document.getElementById('customer-order-confirmation-details').innerText =
        `Order ${orderCode} for Table ${tableNumber}.`;
    document.getElementById('customer-order-confirmation-total').innerText = `₱${total.toFixed(2)}`;

    const statusMessage = document.getElementById('customer-order-status-message');
    const readyTime = document.getElementById('customer-order-ready-time');
    if (isConfirmed) {
        statusMessage.innerText = 'Your order is confirmed. Please wait about 5 minutes while it is prepared, and bring the exact cash amount shown above.';
        if (readyAt && !Number.isNaN(readyAt.getTime())) {
            readyTime.innerText = readyAt.getTime() <= Date.now()
                ? 'The estimated 5-minute wait has passed. Please check with staff.'
                : `Estimated ready around ${readyAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`;
            readyTime.classList.remove('hidden');
        } else {
            readyTime.innerText = 'Estimated preparation time: about 5 minutes from confirmation.';
            readyTime.classList.remove('hidden');
        }
        if (notifyOnConfirmation && priorStatus !== 'confirmed') {
            showToast('Your order is confirmed. Please wait about 5 minutes and prepare the exact cash amount.', 'success');
        }
    } else {
        statusMessage.innerText = 'Waiting for staff to confirm your order. Prepare the exact cash amount shown.';
        readyTime.innerText = '';
        readyTime.classList.add('hidden');
    }
}

document.querySelectorAll('.checkout-trigger').forEach(button => {
    button.addEventListener('click', openCheckout);
});

document.getElementById('customer-new-order-btn').addEventListener('click', () => {
    sessionStorage.removeItem('qs_active_customer_order_id');
    sessionStorage.removeItem('qs_active_customer_table');
    sessionStorage.removeItem('qs_active_customer_order_status');
    activeCustomerOrderId = '';
    document.getElementById('customer-order-confirmation').classList.add('hidden');
    document.querySelector('.customer-pos-layout').classList.remove('hidden');
    document.getElementById('customer-menu-grid').scrollIntoView({ behavior: 'smooth', block: 'start' });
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

    const customerThemeButton = document.getElementById('customer-theme-btn');
    if (customerThemeButton) {
        const nextTheme = theme === 'light' ? 'dark' : 'light';
        const icon = nextTheme === 'light' ? 'sun' : 'moon';
        customerThemeButton.innerHTML = `<i class="ph ph-${icon}" aria-hidden="true"></i>`;
        customerThemeButton.title = `Switch to ${nextTheme} mode`;
        customerThemeButton.setAttribute('aria-label', `Switch to ${nextTheme} mode`);
    }
}

// Load saved theme
const savedTheme = localStorage.getItem('qs_theme') || 'dark';
applyTheme(savedTheme);

document.getElementById('theme-dark')?.addEventListener('click', () => applyTheme('dark'));
document.getElementById('theme-light')?.addEventListener('click', () => applyTheme('light'));
document.getElementById('customer-theme-btn')?.addEventListener('click', () => {
    applyTheme(document.body.classList.contains('light-mode') ? 'dark' : 'light');
});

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
        order_type: order.order_type || 'payment',
        created_at: order.created_at || new Date().toISOString()
    };

    const filtered = notifications.filter(item => item.id !== entry.id);
    filtered.unshift(entry);
    setAdminNotifications(filtered.slice(0, 20));
    renderAdminNotifications();
}

async function confirmAdminNotification(id) {
    const notifications = getAdminNotifications();
    const order = notifications.find(item => item.id === id);
    if (order && order.order_type === 'customer_order') {
        try {
            const response = await fetch(`${API_URL}?action=confirm_customer_order`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ order_code: id })
            });
            const result = await response.json();
            if (!response.ok || result.status !== 'success' || !result.order) {
                throw new Error(result.message || `HTTP ${response.status}`);
            }

            const confirmedOrder = {
                ...result.order,
                id: result.order.order_code,
                method: 'cash',
                order_type: 'customer_order'
            };
            const updated = getAdminNotifications().map(item => item.id === id ? confirmedOrder : item);
            setAdminNotifications(updated);
            renderAdminNotifications();
            if (isGuestOrder && activeCustomerOrderId === id) {
                renderCustomerOrderConfirmation(confirmedOrder, true);
            }
            showToast('Customer order confirmed. The customer will be notified.', 'success');
            updateAdminDashboard();
        } catch (error) {
            console.error('Customer order confirmation failed:', error);
            showToast('Unable to confirm this order. Please try again.', 'error');
        }
        return;
    }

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
                const actionLabel = item.order_type === 'customer_order'
                    ? (isConfirmed ? 'Order Confirmed' : 'Confirm Order')
                    : (isConfirmed ? 'Payment Confirmed' : 'Confirm Payment');
                const orderSummary = (item.items || []).map(orderItem => `${orderItem.name || 'Item'} x${orderItem.qty || 1}`).join(', ') || 'No items listed';
                return `
                    <div class="nav-alert-item ${isConfirmed ? 'confirmed' : 'pending'}">
                        <strong>Table ${item.table_number}</strong>
                        <p>${orderSummary}</p>
                        <div class="nav-alert-meta">
                            <span>₱${Number(item.total || 0).toFixed(2)}</span>
                            <span>${item.order_type === 'customer_order' ? 'CASH DUE' : (item.method || 'cash').toUpperCase()}</span>
                        </div>
                        <button class="btn btn-primary admin-confirm-btn" data-id="${item.id}" ${isConfirmed ? 'disabled' : ''}>
                            ${actionLabel}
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
        const statusLabel = isConfirmed ? 'Confirmed' : 'Pending';
        const actionLabel = item.order_type === 'customer_order'
            ? (isConfirmed ? 'Order Confirmed' : 'Confirm Order')
            : (isConfirmed ? 'Payment Confirmed' : 'Confirm Payment');

        return `
            <div class="admin-notification-item ${isConfirmed ? 'confirmed' : 'pending'}">
                <div class="admin-notification-header">
                    <div>
                        <strong>Table ${item.table_number}</strong>
                        <span>${new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <span class="admin-notification-status ${isConfirmed ? 'confirmed' : 'pending'}">${statusLabel}</span>
                </div>
                <p>${orderSummary}</p>
                <div class="admin-notification-meta">
                    <span>₱${Number(item.total || 0).toFixed(2)}</span>
                    <span>${item.order_type === 'customer_order' ? 'CASH DUE' : (item.method || 'cash').toUpperCase()}</span>
                </div>
                <button class="btn btn-primary admin-confirm-btn" data-id="${item.id}" ${isConfirmed ? 'disabled' : ''}>
                    ${actionLabel}
                </button>
            </div>
        `;
    }).join('');

    list.querySelectorAll('.admin-confirm-btn').forEach(btn => {
        btn.addEventListener('click', () => confirmAdminNotification(btn.dataset.id));
    });
}

async function syncCustomerOrdersFromServer() {
    if (customerOrderSyncInProgress) return;
    customerOrderSyncInProgress = true;

    try {
        const response = await fetch(`${API_URL}?action=get_customer_orders&ts=${Date.now()}`, { cache: 'no-store' });
        const result = await response.json();
        if (!response.ok || result.status !== 'success' || !Array.isArray(result.orders)) {
            throw new Error(result.message || `HTTP ${response.status}`);
        }

        const notifications = getAdminNotifications();
        let confirmedOrderChanged = false;
        result.orders.slice(0, 20).reverse().forEach(order => {
            const notification = {
                ...order,
                id: order.order_code,
                method: 'cash',
                order_type: 'customer_order'
            };
            const existingIndex = notifications.findIndex(item => item.id === notification.id);
            if (existingIndex >= 0) {
                if (notification.status === 'confirmed' && notifications[existingIndex].status !== 'confirmed') {
                    confirmedOrderChanged = true;
                }
                notifications[existingIndex] = { ...notifications[existingIndex], ...notification };
            } else {
                notifications.unshift(notification);
                confirmedOrderChanged = confirmedOrderChanged || notification.status === 'confirmed';
            }
        });

        setAdminNotifications(notifications.slice(0, 20));
        renderAdminNotifications();
        if (confirmedOrderChanged && !document.getElementById('admin-section').classList.contains('hidden')) {
            updateAdminDashboard();
        }
        customerOrderSyncErrorLogged = false;

        if (isGuestOrder && activeCustomerOrderId) {
            const activeOrder = notifications.find(item => item.id === activeCustomerOrderId);
            if (activeOrder) {
                renderCustomerOrderConfirmation(activeOrder, true);
            }
        }
    } catch (error) {
        if (!customerOrderSyncErrorLogged) {
            console.error('Customer orders could not be refreshed:', error);
            customerOrderSyncErrorLogged = true;
        }
    } finally {
        customerOrderSyncInProgress = false;
    }
}

setInterval(() => {
    const adminIsOpen = !posSection.classList.contains('hidden') || !document.getElementById('admin-section').classList.contains('hidden');
    const customerHasActiveOrder = isGuestOrder && Boolean(activeCustomerOrderId);
    if (adminIsOpen || customerHasActiveOrder) {
        syncCustomerOrdersFromServer();
    }
}, 5000);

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
    let transactions = JSON.parse(localStorage.getItem('qs_transactions')) || [];
    fetch(`${API_URL}?action=get_transactions&ts=${Date.now()}`, { cache: 'no-store' })
        .then(response => response.json().then(data => ({ response, data })))
        .then(({ response, data }) => {
            if (!response.ok || !Array.isArray(data)) {
                throw new Error(`Unable to load dashboard transactions (HTTP ${response.status})`);
            }

            transactions = data.map(transaction => ({
                ...transaction,
                date: transaction.date || transaction.created_at,
                total: Number(transaction.total) || 0,
                items: Array.isArray(transaction.items) ? transaction.items : []
            })).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
            localStorage.setItem('qs_transactions', JSON.stringify(transactions));
            renderAdminDashboard(transactions);
        })
        .catch(error => {
            console.error('Dashboard transactions could not be refreshed:', error);
        });

    renderAdminDashboard(transactions);
}

function renderAdminDashboard(transactions) {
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
}

