/**
 * DukeKart Application Engine
 * All-in-one static e-commerce functionality using localStorage
 * Handles: Auth, Cart, Checkout, Orders, Filters, Product Detail, Razorpay
 */
(function () {
  // Paste your Razorpay Key ID (rzp_test_... or rzp_live_...) here. Empty = demo payment.
  const RAZORPAY_KEY = '';
  'use strict';

  /* ===== HELPERS ===== */
  const $ = (s, p) => (p || document).querySelector(s);
  const $$ = (s, p) => Array.from((p || document).querySelectorAll(s));
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('dk_' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('dk_' + k, JSON.stringify(v)); } catch {} },
    remove(k) { try { localStorage.removeItem('dk_' + k); } catch {} }
  };

  /* figure out asset prefix based on page depth */
  const depth = (() => {
    const p = window.location.pathname;
    if (p.includes('/pages/') || p.includes('/products/')) return 1;
    return 0;
  })();
  const prefix = depth === 0 ? '' : '../';
  const pagesPrefix = depth === 0 ? 'pages/' : (window.location.pathname.includes('/products/') ? '../pages/' : '');
  const productsPrefix = depth === 0 ? 'products/' : (window.location.pathname.includes('/products/') ? '' : '../products/');
  const homeHref = depth === 0 ? 'index.html' : '../index.html';

  /* ===== CATALOG ACCESS ===== */
  function getCats() { return window.DK_CATEGORIES || []; }
  function getProds() { return window.DK_PRODUCTS || []; }
  function findProd(id) { return getProds().find(p => p.id === id); }

  /* ===== AUTH MODULE ===== */
  const Auth = {
    getUser() { return LS.get('user', null); },
    isLoggedIn() { return !!this.getUser(); },
    register(data) {
      const users = LS.get('users', []);
      if (users.find(u => u.email === data.email)) return { ok: false, msg: 'Email already registered' };
      const user = { id: Date.now(), name: data.name, email: data.email, password: data.password, phone: data.phone || '', address: data.address || '', created: new Date().toISOString() };
      users.push(user);
      LS.set('users', users);
      LS.set('user', user);
      return { ok: true, user };
    },
    login(email, password) {
      const users = LS.get('users', []);
      const user = users.find(u => u.email === email && u.password === password);
      if (!user) return { ok: false, msg: 'Invalid email or password' };
      LS.set('user', user);
      return { ok: true, user };
    },
    logout() { LS.remove('user'); window.location.href = homeHref; },
    updateProfile(data) {
      const user = this.getUser();
      if (!user) return;
      Object.assign(user, data);
      LS.set('user', user);
      const users = LS.get('users', []);
      const idx = users.findIndex(u => u.id === user.id);
      if (idx >= 0) { users[idx] = user; LS.set('users', users); }
    }
  };

  /* ===== CART MODULE ===== */
  const Cart = {
    getItems() { return LS.get('cart', []); },
    save(items) { LS.set('cart', items); this.updateBadges(); },
    addItem(productId, qty = 1) {
      const items = this.getItems();
      const existing = items.find(i => i.id === productId);
      if (existing) { existing.qty += qty; }
      else { items.push({ id: productId, qty }); }
      this.save(items);
      this.showToast(productId);
    },
    removeItem(productId) {
      const items = this.getItems().filter(i => i.id !== productId);
      this.save(items);
    },
    updateQty(productId, qty) {
      if (qty <= 0) { this.removeItem(productId); return; }
      const items = this.getItems();
      const item = items.find(i => i.id === productId);
      if (item) { item.qty = qty; this.save(items); }
    },
    getTotal() {
      return this.getItems().reduce((sum, item) => {
        const p = findProd(item.id);
        return sum + (p ? p.price * item.qty : 0);
      }, 0);
    },
    getCount() { return this.getItems().reduce((s, i) => s + i.qty, 0); },
    clear() { this.save([]); },
    updateBadges() {
      const count = this.getCount();
      $$('[data-cart-count]').forEach(el => {
        el.textContent = count;
        el.style.display = count > 0 ? '' : 'none';
      });
    },
    showToast(productId) {
      const p = findProd(productId);
      if (!p) return;
      let toast = $('#dk-cart-toast');
      if (!toast) {
        toast = document.createElement('div');
        toast.id = 'dk-cart-toast';
        toast.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:99999;background:#2C2C1A;color:#fff;padding:12px 20px;border-radius:12px;font-size:14px;font-weight:600;box-shadow:0 4px 20px rgba(0,0,0,0.15);transform:translateY(100px);opacity:0;transition:all 0.3s ease;display:flex;align-items:center;gap:10px;max-width:320px;';
        document.body.appendChild(toast);
      }
      toast.innerHTML = '<i class="fa-solid fa-check-circle" style="color:#C5A54E;font-size:18px;"></i><span>' + p.name.substring(0, 30) + ' added to cart</span>';
      requestAnimationFrame(() => { toast.style.transform = 'translateY(0)'; toast.style.opacity = '1'; });
      clearTimeout(toast._t);
      toast._t = setTimeout(() => { toast.style.transform = 'translateY(100px)'; toast.style.opacity = '0'; }, 2500);
    }
  };

  /* ===== ORDERS MODULE ===== */
  const Orders = {
    getAll() { return LS.get('orders', []); },
    place(orderData) {
      const orders = this.getAll();
      const order = {
        id: 'DK' + Date.now().toString(36).toUpperCase(),
        items: Cart.getItems().map(i => { const p = findProd(i.id); return { ...i, name: p?.name, price: p?.price, img: p?.img }; }),
        total: Cart.getTotal(),
        shipping: orderData.shipping || 0,
        grandTotal: Cart.getTotal() + (orderData.shipping || 0),
        payment: orderData.payment,
        address: orderData.address,
        name: orderData.name,
        email: orderData.email,
        phone: orderData.phone,
        status: 'confirmed',
        date: new Date().toISOString(),
        razorpayId: orderData.razorpayId || null
      };
      orders.unshift(order);
      LS.set('orders', orders);
      Cart.clear();
      return order;
    }
  };

  /* ===== PAYMENT METHODS MODULE ===== */
  const PaymentMethods = {
    getAll() { return LS.get('payment_methods', []); },
    add(method) {
      const methods = this.getAll();
      method.id = Date.now();
      methods.push(method);
      LS.set('payment_methods', methods);
      return method;
    },
    remove(id) {
      const methods = this.getAll().filter(m => m.id !== id);
      LS.set('payment_methods', methods);
    }
  };

  /* ===== PRODUCT CARD RENDERER ===== */
  function renderProductCard(p, assetBase) {
    const ab = assetBase || prefix;
    const disc = p.mrp > p.price ? Math.round((1 - p.price / p.mrp) * 100) : 0;
    const stars = '★'.repeat(Math.floor(p.rating)) + (p.rating % 1 >= 0.5 ? '½' : '');
    const detailHref = (depth === 0 ? 'products/' : (window.location.pathname.includes('/products/') ? '' : '../products/')) + 'product-detail.html?id=' + p.id;
    return `
      <div class="bg-white rounded-xl border border-gray-200 p-3 hover:shadow-lg transition-shadow group dk-product-card" data-product-id="${p.id}" data-category="${p.cat}" data-price="${p.price}" data-rating="${p.rating}">
        <a href="${detailHref}" class="block">
          <div class="relative aspect-square bg-gray-50 rounded-lg overflow-hidden mbe-3">
            
            <img src="${ab}${p.img}" alt="${p.name}" class="w-full h-full object-contain p-2" loading="lazy" onerror="this.style.display='none'">
          </div>
        </a>
        <a href="${detailHref}"><h3 class="text-sm font-semibold text-black truncate">${p.name}</h3></a>
        <div class="flex items-center gap-1 mbs-1">
          <span class="text-xs text-yellow-500">${stars}</span>
          <span class="text-xs text-gray-400">${p.rating} (${p.reviews})</span>
        </div>
        <div class="flex items-center justify-between mbs-2">
          <div>
            <span class="text-sm font-bold text-black">₹${p.price}</span>
            ${p.mrp > p.price ? '<span class="text-xs text-gray-400 line-through ms-1">₹' + p.mrp + '</span>' : ''}
          </div>
          <button class="dk-add-btn inline-flex items-center justify-center rounded-lg bg-primary text-white px-3 py-1.5 text-xs font-semibold hover:bg-[#b8963e] transition-colors" data-add-to-cart="${p.id}">+ ADD</button>
        </div>
      </div>`;
  }

  /* ===== SHOP PAGE FILTERS ===== */
  function initShopFilters() {
    const productList = $('#product-list');
    if (!productList) return;

    const grid = productList.querySelector('.grid');
    if (!grid) return;

    const aside = $('aside.lg\\:w-64') || $('aside');
    if (!aside) return;

    const prods = getProds();
    const cats = getCats();

    // Replace sidebar categories with real data
    const catUl = aside.querySelector('ul');
    if (catUl) {
      catUl.innerHTML = '<li><a href="#" class="text-sm text-primary font-semibold hover:text-primary flex items-center gap-2 dk-cat-filter" data-cat="all"><i class="fa-solid fa-border-all text-xs"></i> All Categories</a></li>' +
        cats.map(c => `<li><a href="#" class="text-sm text-gray-500 hover:text-primary flex items-center gap-2 dk-cat-filter" data-cat="${c.slug}"><i class="fa-solid ${c.icon} text-xs"></i> ${c.name}</a></li>`).join('');
    }

    // Add data attributes to price checkboxes
    const priceLabels = aside.querySelectorAll('input[type="checkbox"]');
    const priceRanges = [
      { min: 0, max: 50 },
      { min: 50, max: 100 },
      { min: 100, max: 300 },
      { min: 300, max: 500 },
      { min: 500, max: 999999 }
    ];

    // Find all price checkboxes (in the Price Range section)
    const priceSectionH3 = Array.from(aside.querySelectorAll('h3')).find(h => h.textContent.includes('Price Range'));
    const priceSection = priceSectionH3?.parentElement;
    const priceCheckboxes = priceSection ? Array.from(priceSection.querySelectorAll('input[type="checkbox"]')) : [];
    priceCheckboxes.forEach((cb, i) => {
      if (priceRanges[i]) {
        cb.dataset.priceMin = priceRanges[i].min;
        cb.dataset.priceMax = priceRanges[i].max;
        cb.classList.add('dk-price-filter');
      }
    });

    // Find rating checkboxes
    const ratingSectionH3 = Array.from(aside.querySelectorAll('h3')).find(h => h.textContent.includes('Rating'));
    const ratingSection = ratingSectionH3?.parentElement;
    const ratingCheckboxes = ratingSection ? Array.from(ratingSection.querySelectorAll('input[type="checkbox"]')) : [];
    const ratingValues = [5, 4, 3];
    ratingCheckboxes.forEach((cb, i) => {
      if (ratingValues[i] !== undefined) {
        cb.dataset.ratingMin = ratingValues[i];
        cb.classList.add('dk-rating-filter');
      }
    });

    // Sort select
    const sortSelect = productList.querySelector('select');

    // Check URL for category filter
    const urlParams = new URLSearchParams(window.location.search);
    const urlCat = urlParams.get('cat');

    let activeCat = urlCat || 'all';
    let query = (urlParams.get('q') || '').toLowerCase();
    const clear = document.createElement('button');
    clear.type = 'button'; clear.className = 'dk-clear'; clear.textContent = 'Clear filters';
    aside.appendChild(clear);
    clear.onclick = () => { window.location.href = window.location.pathname; };

    function renderProducts() {
      // Get active filters
      const selectedPrices = $$('.dk-price-filter:checked', aside).map(cb => ({ min: +cb.dataset.priceMin, max: +cb.dataset.priceMax }));
      const selectedRatings = $$('.dk-rating-filter:checked', aside).map(cb => +cb.dataset.ratingMin);
      const minRating = selectedRatings.length > 0 ? Math.min(...selectedRatings) : 0;

      let filtered = prods.filter(p => {
        if (query && !(p.name + ' ' + p.cat + ' ' + p.desc).toLowerCase().includes(query)) return false;
        if (activeCat !== 'all' && p.cat !== activeCat) return false;
        if (selectedPrices.length > 0 && !selectedPrices.some(pr => p.price >= pr.min && p.price < pr.max)) return false;
        if (minRating > 0 && p.rating < minRating) return false;
        return true;
      });

      // Sort
      const sortVal = sortSelect?.value || '';
      if (sortVal.includes('Low to High')) filtered.sort((a, b) => a.price - b.price);
      else if (sortVal.includes('High to Low')) filtered.sort((a, b) => b.price - a.price);
      else if (sortVal.includes('Newest')) filtered.sort((a, b) => b.order - a.order);
      else if (sortVal.includes('Rating')) filtered.sort((a, b) => b.rating - a.rating);

      grid.innerHTML = filtered.length > 0
        ? filtered.map(p => renderProductCard(p)).join('')
        : '<div class="col-span-full text-center py-12"><i class="fa-solid fa-box-open text-4xl text-gray-300 mbe-3"></i><p class="text-gray-400">No products found matching your filters</p></div>';

      // Update count text
      const h2 = productList.querySelector('h2');
      if (h2) h2.textContent = `Shop all groceries (${filtered.length})`;

      bindAddButtons();
    }

    // Category click handlers
    aside.addEventListener('click', e => {
      const catLink = e.target.closest('.dk-cat-filter');
      if (!catLink) return;
      e.preventDefault();
      activeCat = catLink.dataset.cat;
      $$('.dk-cat-filter', aside).forEach(a => {
        a.classList.toggle('text-primary', a.dataset.cat === activeCat);
        a.classList.toggle('font-semibold', a.dataset.cat === activeCat);
        a.classList.toggle('text-gray-500', a.dataset.cat !== activeCat);
      });
      renderProducts();
    });

    // Set initial active category from URL
    if (urlCat) {
      $$('.dk-cat-filter', aside).forEach(a => {
        a.classList.toggle('text-primary', a.dataset.cat === urlCat);
        a.classList.toggle('font-semibold', a.dataset.cat === urlCat);
        a.classList.toggle('text-gray-500', a.dataset.cat !== urlCat);
      });
    }

    // Filter change handlers
    aside.addEventListener('change', e => {
      if (e.target.matches('.dk-price-filter, .dk-rating-filter')) renderProducts();
    });

    if (sortSelect) sortSelect.addEventListener('change', renderProducts);

    renderProducts();
  }

  /* ===== PRODUCT DETAIL PAGE ===== */
  function initProductDetail() {
    const main = $('#dk-product-detail');
    if (!main) return;

    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    const p = findProd(id);

    if (!p) {
      main.innerHTML = '<div class="text-center py-20"><h2 class="text-2xl font-bold text-black mbe-4">Product Not Found</h2><a href="' + (depth === 0 ? 'pages/' : '') + 'shop-filter-1.html" class="text-primary hover:underline">Back to Shop</a></div>';
      return;
    }

    document.title = p.name + ' — DukeKart';
    const disc = p.mrp > p.price ? Math.round((1 - p.price / p.mrp) * 100) : 0;
    const starsHtml = Array.from({ length: 5 }, (_, i) => i < Math.floor(p.rating) ? '<span class="text-yellow-500">★</span>' : '<span class="text-gray-300">★</span>').join('');

    main.innerHTML = `
      <div class="container py-6">
        <nav class="text-sm text-gray-400 mbe-6"><a href="${homeHref}" class="hover:text-primary">Home</a> / <a href="${pagesPrefix}shop-filter-1.html" class="hover:text-primary">Shop</a> / <span class="text-gray-600">${p.name}</span></nav>
        <div class="grid lg:grid-cols-2 gap-8 lg:gap-12">
          <!-- Images -->
          <div class="space-y-4">
            <div class="dk-main bg-gray-50 rounded-2xl p-6 aspect-square flex items-center justify-center border border-gray-200">
              <img id="main-product-img" src="${prefix}${p.img}" alt="${p.name}" class="max-h-full max-w-full object-contain">
            </div>
            <div class="flex gap-3 overflow-x-auto pb-2">
              ${p.imgs.map((img, i) => `<button class="shrink-0 w-20 h-20 rounded-xl border-2 ${i === 0 ? 'border-primary' : 'border-gray-200'} bg-gray-50 p-1 hover:border-primary transition-colors dk-thumb" data-img="${prefix}${img}"><img src="${prefix}${img}" alt="" class="w-full h-full object-contain"></button>`).join('')}
            </div>
          </div>
          <!-- Info -->
          <div>
            <span class="inline-flex items-center gap-1.5 rounded-full bg-green-50 text-green-600 px-3 py-1 text-xs font-semibold mbe-3"><i class="fa-solid fa-check-circle"></i> IN STOCK</span>
            <h1 class="text-2xl lg:text-3xl font-bold text-black mbe-2">${p.name}</h1>
            <div class="flex items-center gap-2 mbe-3">
              <div class="flex">${starsHtml}</div>
              <span class="text-sm text-gray-400">(${p.reviews} reviews)</span>
              <span class="text-sm text-gray-400">| SKU: ${p.sku}</span>
            </div>
            <div class="flex items-center gap-3 mbe-4">
              ${p.mrp > p.price ? '<span class="text-lg text-gray-400 line-through">₹' + p.mrp + '</span>' : ''}
              <span class="text-3xl font-bold text-black">₹${p.price}</span>
              ${disc > 0 ? '<span class="rounded bg-green-100 text-green-700 px-2 py-0.5 text-sm font-semibold">Save ' + disc + '%</span>' : ''}
            </div>
            <p class="text-gray-500 leading-relaxed mbe-6">${p.desc}</p>

            ${p.sizes.length > 1 ? `
            <div class="mbe-5">
              <span class="text-sm font-semibold text-black mbe-2 block">Quantity:</span>
              <div class="flex flex-wrap gap-2">
                ${p.sizes.map((s, i) => `<button class="rounded-full border-2 ${i === 0 ? 'border-primary text-primary' : 'border-gray-200 text-gray-500'} px-4 py-1.5 text-sm font-medium hover:border-primary hover:text-primary transition-colors dk-size-btn">${s}</button>`).join('')}
              </div>
            </div>` : ''}

            <div class="flex items-center gap-4 mbe-6">
              <div class="flex items-center border-2 border-gray-200 rounded-full overflow-hidden">
                <button class="dk-detail-qty-minus w-10 h-10 flex items-center justify-center text-gray-500 hover:bg-gray-100 transition-colors"><i class="fa-solid fa-minus text-xs"></i></button>
                <span class="dk-detail-qty w-12 text-center font-bold text-black">1</span>
                <button class="dk-detail-qty-plus w-10 h-10 flex items-center justify-center text-gray-500 hover:bg-gray-100 transition-colors"><i class="fa-solid fa-plus text-xs"></i></button>
              </div>
              <button class="dk-detail-add-btn flex-1 h-12 rounded-full bg-primary text-white font-bold text-base hover:bg-[#b8963e] transition-colors flex items-center justify-center gap-2" data-add-to-cart="${p.id}">
                <i class="fa-solid fa-cart-plus"></i> Add To Cart
              </button>
            </div>

            <div class="border-t border-gray-200 pt-5 space-y-3">
              <div class="flex items-center gap-3 text-sm text-gray-500"><i class="fa-solid fa-truck text-primary w-5"></i> Estimated Delivery: 2-4 days</div>
              <div class="flex items-center gap-3 text-sm text-gray-500"><i class="fa-solid fa-rotate-left text-primary w-5"></i> 7 Days Returns</div>
              <div class="flex items-center gap-3 text-sm text-gray-500"><i class="fa-solid fa-shield-halved text-primary w-5"></i> 100% Satisfaction Guaranteed</div>
            </div>

            <div class="flex items-center gap-4 mbs-5">
              <button class="text-sm text-gray-500 hover:text-primary flex items-center gap-1.5"><i class="fa-solid fa-share-nodes"></i> Share</button>
            </div>
          </div>
        </div>

        <!-- Related Products -->
        <div class="mbs-12">
          <h2 class="text-xl font-bold text-black mbe-6">You May Also Like</h2>
          <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4" id="related-products"></div>
        </div>
      </div>`;

    // Thumbnail clicks
    $$('.dk-thumb', main).forEach(btn => {
      btn.addEventListener('click', () => {
        $('#main-product-img').src = btn.dataset.img;
        $$('.dk-thumb', main).forEach(b => b.classList.replace('border-primary', 'border-gray-200'));
        btn.classList.replace('border-gray-200', 'border-primary');
      });
    });

    // Size buttons
    $$('.dk-size-btn', main).forEach(btn => {
      btn.addEventListener('click', () => {
        $$('.dk-size-btn', main).forEach(b => { b.classList.replace('border-primary', 'border-gray-200'); b.classList.replace('text-primary', 'text-gray-500'); });
        btn.classList.replace('border-gray-200', 'border-primary');
        btn.classList.replace('text-gray-500', 'text-primary');
      });
    });

    // Quantity
    let qty = 1;
    const qtyEl = $('.dk-detail-qty', main);
    $('.dk-detail-qty-minus', main)?.addEventListener('click', () => { if (qty > 1) { qty--; qtyEl.textContent = qty; } });
    $('.dk-detail-qty-plus', main)?.addEventListener('click', () => { qty++; qtyEl.textContent = qty; });

    // Add to cart
    $('.dk-detail-add-btn', main)?.addEventListener('click', () => { Cart.addItem(p.id, qty); });

    // Related products
    const related = getProds().filter(rp => rp.cat === p.cat && rp.id !== p.id).slice(0, 5);
    const relGrid = $('#related-products');
    if (relGrid) {
      relGrid.innerHTML = related.map(rp => renderProductCard(rp)).join('');
      bindAddButtons();
    }
  }

  /* ===== CART PAGE ===== */
  function initCartPage() {
    const cartContainer = $('#dk-cart-page');
    if (!cartContainer) return;

    function renderCart() {
      const items = Cart.getItems();
      if (items.length === 0) {
        cartContainer.innerHTML = `
          <div class="text-center py-16">
            <i class="fa-solid fa-cart-shopping text-6xl text-gray-200 mbe-4"></i>
            <h2 class="text-2xl font-bold text-black mbe-2">Your cart is empty</h2>
            <p class="text-gray-400 mbe-6">Looks like you haven't added anything to your cart yet.</p>
            <a href="${pagesPrefix}shop-filter-1.html" class="inline-flex items-center gap-2 rounded-full bg-primary text-white px-6 py-3 font-semibold hover:bg-[#b8963e] transition-colors"><i class="fa-solid fa-arrow-left"></i> Continue Shopping</a>
          </div>`;
        return;
      }

      const subtotal = Cart.getTotal();
      const shipping = subtotal >= 499 ? 0 : 40;
      const total = subtotal + shipping;

      cartContainer.innerHTML = `
        <div class="grid lg:grid-cols-3 gap-8">
          <div class="lg:col-span-2 space-y-4">
            <h2 class="text-xl font-bold text-black mbe-2">Shopping Cart (${items.length} items)</h2>
            ${items.map(item => {
              const p = findProd(item.id);
              if (!p) return '';
              return `
                <div class="bg-white rounded-xl border border-gray-200 p-4 flex gap-4 items-center dk-cart-item" data-cart-id="${item.id}">
                  <a href="${productsPrefix}product-detail.html?id=${p.id}" class="shrink-0 w-20 h-20 bg-gray-50 rounded-lg p-2">
                    <img src="${prefix}${p.img}" alt="${p.name}" class="w-full h-full object-contain">
                  </a>
                  <div class="flex-1 min-w-0">
                    <a href="${productsPrefix}product-detail.html?id=${p.id}"><h3 class="font-semibold text-black truncate">${p.name}</h3></a>
                    <p class="text-sm text-gray-400">${getCats().find(c => c.slug === p.cat)?.name || ''}</p>
                    <div class="flex items-center gap-3 mbs-2">
                      <div class="flex items-center border border-gray-200 rounded-full overflow-hidden">
                        <button class="dk-cart-minus w-8 h-8 flex items-center justify-center text-gray-500 hover:bg-gray-100" data-id="${item.id}"><i class="fa-solid fa-minus text-xs"></i></button>
                        <span class="w-8 text-center text-sm font-bold text-black">${item.qty}</span>
                        <button class="dk-cart-plus w-8 h-8 flex items-center justify-center text-gray-500 hover:bg-gray-100" data-id="${item.id}"><i class="fa-solid fa-plus text-xs"></i></button>
                      </div>
                      <span class="font-bold text-black">₹${p.price * item.qty}</span>
                      ${p.mrp > p.price ? '<span class="text-xs text-gray-400 line-through">₹' + (p.mrp * item.qty) + '</span>' : ''}
                    </div>
                  </div>
                  <button class="dk-cart-remove text-gray-300 hover:text-red-500 transition-colors" data-id="${item.id}"><i class="fa-solid fa-trash text-base"></i></button>
                </div>`;
            }).join('')}
          </div>
          <div>
            <div class="bg-white rounded-xl border border-gray-200 p-6 sticky top-24">
              <h3 class="font-bold text-black text-lg mbe-4">Order Summary</h3>
              <div class="space-y-3 text-sm">
                <div class="flex justify-between"><span class="text-gray-500">Subtotal</span><span class="font-semibold text-black">₹${subtotal}</span></div>
                <div class="flex justify-between"><span class="text-gray-500">Shipping</span><span class="font-semibold ${shipping === 0 ? 'text-green-600' : 'text-black'}">${shipping === 0 ? 'FREE' : '₹' + shipping}</span></div>
                ${shipping > 0 ? '<p class="text-xs text-gray-400">Free shipping on orders above ₹499</p>' : ''}
                <hr class="border-gray-200">
                <div class="flex justify-between text-base"><span class="font-bold text-black">Total</span><span class="font-bold text-black">₹${total}</span></div>
              </div>
              <a href="${pagesPrefix}checkout.html" class="mbs-5 w-full h-12 rounded-full bg-primary text-white font-bold flex items-center justify-center gap-2 hover:bg-[#b8963e] transition-colors">
                <i class="fa-solid fa-lock text-sm"></i> Proceed to Checkout
              </a>
              <a href="${pagesPrefix}shop-filter-1.html" class="mbs-3 w-full text-center block text-sm text-primary hover:underline">Continue Shopping</a>
            </div>
          </div>
        </div>`;

      // Bind cart events
      $$('.dk-cart-minus').forEach(btn => btn.addEventListener('click', () => {
        const item = Cart.getItems().find(i => i.id === btn.dataset.id);
        if (item) Cart.updateQty(btn.dataset.id, item.qty - 1);
        renderCart();
      }));
      $$('.dk-cart-plus').forEach(btn => btn.addEventListener('click', () => {
        const item = Cart.getItems().find(i => i.id === btn.dataset.id);
        if (item) Cart.updateQty(btn.dataset.id, item.qty + 1);
        renderCart();
      }));
      $$('.dk-cart-remove').forEach(btn => btn.addEventListener('click', () => {
        Cart.removeItem(btn.dataset.id);
        renderCart();
      }));
    }

    renderCart();
  }

  /* ===== CHECKOUT PAGE ===== */
  function initCheckoutPage() {
    const form = $('#dk-checkout-form');
    if (!form) return;

    const user = Auth.getUser();
    if (user) {
      const nameField = form.querySelector('[name="fullname"]');
      const emailField = form.querySelector('[name="email"]');
      const phoneField = form.querySelector('[name="phone"]');
      if (nameField && user.name) nameField.value = user.name;
      if (emailField && user.email) emailField.value = user.email;
      if (phoneField && user.phone) phoneField.value = user.phone;
    }

    // Render order summary
    const summaryEl = $('#dk-checkout-summary');
    if (summaryEl) {
      const items = Cart.getItems();
      const subtotal = Cart.getTotal();
      const shipping = subtotal >= 499 ? 0 : 40;
      const total = subtotal + shipping;
      summaryEl.innerHTML = `
        <div class="space-y-3">
          ${items.map(i => { const p = findProd(i.id); return p ? `<div class="flex justify-between text-sm"><span class="text-gray-500">${p.name.substring(0, 25)}... x${i.qty}</span><span class="font-semibold">₹${p.price * i.qty}</span></div>` : ''; }).join('')}
          <hr class="border-gray-200">
          <div class="flex justify-between text-sm"><span class="text-gray-500">Subtotal</span><span class="font-semibold">₹${subtotal}</span></div>
          <div class="flex justify-between text-sm"><span class="text-gray-500">Shipping</span><span class="font-semibold ${shipping === 0 ? 'text-green-600' : ''}">${shipping === 0 ? 'FREE' : '₹' + shipping}</span></div>
          <hr class="border-gray-200">
          <div class="flex justify-between text-lg"><span class="font-bold text-black">Total</span><span class="font-bold text-black">₹${total}</span></div>
        </div>`;
    }

    // Payment method toggle
    const paymentRadios = form.querySelectorAll('[name="payment"]');
    paymentRadios.forEach(r => r.addEventListener('change', () => {
      const razorpayInfo = $('#razorpay-info');
      if (razorpayInfo) razorpayInfo.style.display = r.value === 'online' ? 'block' : 'none';
    }));

    form.addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(form);
      const data = Object.fromEntries(fd);

      if (!data.fullname || !data.email || !data.phone || !data.address || !data.city || !data.pincode) {
        alert('Please fill all required fields');
        return;
      }

      if (Cart.getItems().length === 0) {
        alert('Your cart is empty');
        return;
      }

      const paymentMethod = data.payment || 'cod';
      const subtotal = Cart.getTotal();
      const shipping = subtotal >= 499 ? 0 : 40;
      const total = subtotal + shipping;

      if (paymentMethod === 'online') {
        // Razorpay payment
        if (RAZORPAY_KEY && typeof Razorpay === 'undefined') {
          alert('Payment gateway loading... Please try again.');
          return;
        }
        const options = {
          key: RAZORPAY_KEY,
          amount: total * 100,
          currency: 'INR',
          name: 'DukeKart',
          description: 'Order Payment',
          image: prefix + 'assets/images/logo/logo-dukekart.png',
          handler: function (response) {
            const order = Orders.place({
              payment: 'online',
              shipping,
              name: data.fullname,
              email: data.email,
              phone: data.phone,
              address: data.address + ', ' + data.city + ' - ' + data.pincode,
              razorpayId: response.razorpay_payment_id
            });
            window.location.href = pagesPrefix + 'orders.html?placed=' + order.id;
          },
          prefill: { name: data.fullname, email: data.email, contact: data.phone },
          theme: { color: '#C5A54E' }
        };
        try {
          if (!RAZORPAY_KEY) { if (document.getElementById('dk-demo')) return; const d = document.createElement('dialog'); d.id = 'dk-demo'; d.innerHTML = '<p><b>Demo payment</b><br>No money is charged. Amount: ₹' + total + '</p><button type="button" value="ok">Pay (demo)</button> <button type="button">Cancel</button>'; document.body.appendChild(d); d.onclick = e => { if (e.target.tagName !== 'BUTTON') return; d.remove(); if (e.target.value) options.handler({ razorpay_payment_id: 'pay_demo_' + Date.now() }); }; d.showModal(); return; }
          const rzp = new Razorpay(options);
          rzp.open();
        } catch (err) {
          alert('Payment could not be started. Please try again.');
        }
      } else {
        // Cash on Delivery
        const order = Orders.place({
          payment: 'cod',
          shipping,
          name: data.fullname,
          email: data.email,
          phone: data.phone,
          address: data.address + ', ' + data.city + ' - ' + data.pincode
        });
        window.location.href = pagesPrefix + 'orders.html?placed=' + order.id;
      }
    });
  }

  /* ===== ORDERS PAGE ===== */
  function initOrdersPage() {
    const container = $('#dk-orders-page');
    if (!container) return;

    const params = new URLSearchParams(window.location.search);
    const justPlaced = params.get('placed');

    const orders = Orders.getAll();

    if (orders.length === 0 && !justPlaced) {
      container.innerHTML = `
        <div class="text-center py-16">
          <i class="fa-solid fa-box text-6xl text-gray-200 mbe-4"></i>
          <h2 class="text-2xl font-bold text-black mbe-2">No orders yet</h2>
          <p class="text-gray-400 mbe-6">Start shopping and your orders will appear here.</p>
          <a href="${pagesPrefix}shop-filter-1.html" class="inline-flex items-center gap-2 rounded-full bg-primary text-white px-6 py-3 font-semibold hover:bg-[#b8963e] transition-colors">Start Shopping</a>
        </div>`;
      return;
    }

    container.innerHTML = `
      ${justPlaced ? `
        <div class="bg-green-50 border border-green-200 rounded-xl p-6 mbe-6 text-center">
          <i class="fa-solid fa-check-circle text-4xl text-green-500 mbe-3"></i>
          <h2 class="text-xl font-bold text-green-800 mbe-1">Order Placed Successfully!</h2>
          <p class="text-green-600">Order ID: <strong>${justPlaced}</strong></p>
        </div>` : ''}
      <h2 class="text-xl font-bold text-black mbe-6">My Orders (${orders.length})</h2>
      <div class="space-y-4">
        ${orders.map(order => `
          <div class="bg-white rounded-xl border border-gray-200 p-5">
            <div class="flex flex-wrap items-center justify-between gap-3 mbe-4">
              <div>
                <span class="text-sm text-gray-400">Order #</span>
                <span class="font-bold text-black ms-1">${order.id}</span>
              </div>
              <div class="flex items-center gap-3">
                <span class="text-sm text-gray-400">${new Date(order.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                <span class="inline-flex items-center gap-1 rounded-full ${order.status === 'confirmed' ? 'bg-green-50 text-green-600' : 'bg-yellow-50 text-yellow-600'} px-3 py-1 text-xs font-semibold">
                  <i class="fa-solid fa-${order.status === 'confirmed' ? 'check-circle' : 'clock'}"></i> ${order.status === 'confirmed' ? 'Confirmed' : 'Processing'}
                </span>
              </div>
            </div>
            <div class="space-y-2">
              ${order.items.map(i => `
                <div class="flex items-center gap-3">
                  <div class="w-12 h-12 bg-gray-50 rounded-lg p-1 shrink-0">
                    <img src="${prefix}${i.img}" alt="" class="w-full h-full object-contain">
                  </div>
                  <div class="flex-1 min-w-0">
                    <p class="text-sm font-semibold text-black truncate">${i.name}</p>
                    <p class="text-xs text-gray-400">Qty: ${i.qty} × ₹${i.price}</p>
                  </div>
                  <span class="text-sm font-bold text-black">₹${i.price * i.qty}</span>
                </div>`).join('')}
            </div>
            <hr class="border-gray-100 my-3">
            <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span class="text-gray-400">Payment: <strong class="text-black">${order.payment === 'cod' ? 'Cash on Delivery' : 'Online (Razorpay)'}</strong></span>
              <span class="font-bold text-lg text-black">Total: ₹${order.grandTotal}</span>
            </div>
          </div>`).join('')}
      </div>`;
  }

  /* ===== ALL CATEGORIES PAGE ===== */
  function initAllCategoriesPage() {
    const container = $('#dk-all-categories');
    if (!container) return;

    const cats = getCats();
    container.innerHTML = `
      <h2 class="text-2xl font-bold text-black mbe-8 text-center">All Categories</h2>
      <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
        ${cats.map(c => {
          const count = getProds().filter(p => p.cat === c.slug).length;
          return `
            <a href="${pagesPrefix}shop-filter-1.html?cat=${c.slug}" class="group text-center">
              <div class="bg-gray-50 rounded-2xl p-6 mbe-3 transition-all group-hover:shadow-lg group-hover:border-primary border-2 border-transparent">
                <img src="${prefix}${c.img}" alt="${c.name}" class="w-24 h-24 mx-auto object-contain group-hover:scale-105 transition-transform">
              </div>
              <h3 class="font-semibold text-black group-hover:text-primary transition-colors">${c.name}</h3>
              <p class="text-sm text-gray-400">${count} products</p>
            </a>`;
        }).join('')}
      </div>`;
  }

  /* ===== LOGIN PAGE ===== */
  function initLoginPage() {
    const form = $('#dk-login-form');
    if (!form) return;

    if (Auth.isLoggedIn()) {
      window.location.href = pagesPrefix + 'account.html';
      return;
    }

    form.addEventListener('submit', e => {
      e.preventDefault();
      const email = form.querySelector('[name="email"]')?.value;
      const password = form.querySelector('[name="password"]')?.value;
      if (!email || !password) { alert('Please fill all fields'); return; }
      const result = Auth.login(email, password);
      if (result.ok) {
        window.location.href = pagesPrefix + 'account.html';
      } else {
        const errEl = form.querySelector('.dk-error');
        if (errEl) errEl.textContent = result.msg;
        else alert(result.msg);
      }
    });
  }

  /* ===== REGISTER PAGE ===== */
  function initRegisterPage() {
    const form = $('#dk-register-form');
    if (!form) return;

    if (Auth.isLoggedIn()) {
      window.location.href = pagesPrefix + 'account.html';
      return;
    }

    form.addEventListener('submit', e => {
      e.preventDefault();
      const name = form.querySelector('[name="name"]')?.value;
      const email = form.querySelector('[name="email"]')?.value;
      const password = form.querySelector('[name="password"]')?.value;
      const phone = form.querySelector('[name="phone"]')?.value || '';
      if (!name || !email || !password) { alert('Please fill all required fields'); return; }
      const result = Auth.register({ name, email, password, phone });
      if (result.ok) {
        window.location.href = pagesPrefix + 'account.html';
      } else {
        const errEl = form.querySelector('.dk-error');
        if (errEl) errEl.textContent = result.msg;
        else alert(result.msg);
      }
    });
  }

  /* ===== ACCOUNT PAGE ===== */
  function initAccountPage() {
    const container = $('#dk-account-page');
    if (!container) return;

    if (!Auth.isLoggedIn()) {
      window.location.href = pagesPrefix + 'login.html';
      return;
    }

    const user = Auth.getUser();
    container.innerHTML = `
      <div class="grid lg:grid-cols-4 gap-6">
        <!-- Sidebar -->
        <div class="lg:col-span-1">
          <div class="bg-white rounded-xl border border-gray-200 p-5">
            <div class="text-center mbe-4">
              <div class="w-20 h-20 rounded-full bg-primary text-white flex items-center justify-center mx-auto text-2xl font-bold mbe-3">${(user.name || 'U').charAt(0).toUpperCase()}</div>
              <h3 class="font-bold text-black">${user.name || 'User'}</h3>
              <p class="text-sm text-gray-400">${user.email}</p>
            </div>
            <nav class="space-y-1">
              <a href="${pagesPrefix}account.html" class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium bg-brand-100 text-primary"><i class="fa-solid fa-user w-5"></i> My Profile</a>
              <a href="${pagesPrefix}orders.html" class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-500 hover:bg-gray-50 hover:text-primary"><i class="fa-solid fa-box w-5"></i> Orders</a>
              <a href="${pagesPrefix}payment-methods.html" class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-500 hover:bg-gray-50 hover:text-primary"><i class="fa-solid fa-credit-card w-5"></i> Payment Methods</a>
              <a href="${pagesPrefix}help-center.html" class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-500 hover:bg-gray-50 hover:text-primary"><i class="fa-solid fa-circle-question w-5"></i> Help Center</a>
              <button class="dk-logout-btn flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-red-500 hover:bg-red-50 w-full text-start"><i class="fa-solid fa-right-from-bracket w-5"></i> Logout</button>
            </nav>
          </div>
        </div>
        <!-- Main -->
        <div class="lg:col-span-3">
          <div class="bg-white rounded-xl border border-gray-200 p-6">
            <h2 class="text-xl font-bold text-black mbe-6">My Profile</h2>
            <form id="dk-profile-form" class="space-y-4">
              <div class="grid sm:grid-cols-2 gap-4">
                <div>
                  <label class="text-sm font-medium text-gray-600 mbe-1 block">Full Name</label>
                  <input name="name" value="${user.name || ''}" class="w-full h-11 rounded-lg border border-gray-200 px-4 text-sm outline-none focus:border-primary">
                </div>
                <div>
                  <label class="text-sm font-medium text-gray-600 mbe-1 block">Email</label>
                  <input name="email" value="${user.email || ''}" class="w-full h-11 rounded-lg border border-gray-200 px-4 text-sm outline-none focus:border-primary" readonly>
                </div>
                <div>
                  <label class="text-sm font-medium text-gray-600 mbe-1 block">Phone</label>
                  <input name="phone" value="${user.phone || ''}" class="w-full h-11 rounded-lg border border-gray-200 px-4 text-sm outline-none focus:border-primary">
                </div>
                <div>
                  <label class="text-sm font-medium text-gray-600 mbe-1 block">Address</label>
                  <input name="address" value="${user.address || ''}" class="w-full h-11 rounded-lg border border-gray-200 px-4 text-sm outline-none focus:border-primary">
                </div>
              </div>
              <button type="submit" class="rounded-full bg-primary text-white px-6 py-2.5 font-semibold hover:bg-[#b8963e] transition-colors">Save Changes</button>
            </form>
          </div>
        </div>
      </div>`;

    // Profile form
    $('#dk-profile-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      Auth.updateProfile({ name: fd.get('name'), phone: fd.get('phone'), address: fd.get('address') });
      alert('Profile updated successfully!');
    });

    // Logout
    $('.dk-logout-btn')?.addEventListener('click', () => Auth.logout());
  }

  /* ===== PAYMENT METHODS PAGE ===== */
  function initPaymentMethodsPage() {
    const container = $('#dk-payment-methods');
    if (!container) return;

    if (!Auth.isLoggedIn()) {
      window.location.href = pagesPrefix + 'login.html';
      return;
    }

    function render() {
      const methods = PaymentMethods.getAll();
      container.innerHTML = `
        <h2 class="text-xl font-bold text-black mbe-6">Payment Methods</h2>
        ${methods.length > 0 ? `
          <div class="space-y-3 mbe-6">
            ${methods.map(m => `
              <div class="bg-white rounded-xl border border-gray-200 p-4 flex items-center justify-between">
                <div class="flex items-center gap-3">
                  <i class="fa-solid fa-credit-card text-xl text-primary"></i>
                  <div>
                    <p class="font-semibold text-black">${m.type === 'card' ? 'Card' : 'UPI'}: ${m.label}</p>
                    <p class="text-sm text-gray-400">${m.detail || ''}</p>
                  </div>
                </div>
                <button class="dk-remove-pm text-gray-300 hover:text-red-500" data-id="${m.id}"><i class="fa-solid fa-trash"></i></button>
              </div>`).join('')}
          </div>` : '<p class="text-gray-400 mbe-6">No payment methods saved yet.</p>'}
        <div class="bg-white rounded-xl border border-gray-200 p-6">
          <h3 class="font-bold text-black mbe-4">Add New Payment Method</h3>
          <form id="dk-add-pm-form" class="space-y-4">
            <div>
              <label class="text-sm font-medium text-gray-600 mbe-1 block">Type</label>
              <select name="type" class="w-full h-11 rounded-lg border border-gray-200 px-4 text-sm outline-none focus:border-primary">
                <option value="card">Credit/Debit Card</option>
                <option value="upi">UPI</option>
              </select>
            </div>
            <div>
              <label class="text-sm font-medium text-gray-600 mbe-1 block">Card Number / UPI ID</label>
              <input name="label" placeholder="**** **** **** 1234 or name@upi" class="w-full h-11 rounded-lg border border-gray-200 px-4 text-sm outline-none focus:border-primary" required>
            </div>
            <div>
              <label class="text-sm font-medium text-gray-600 mbe-1 block">Name on Card (optional)</label>
              <input name="detail" class="w-full h-11 rounded-lg border border-gray-200 px-4 text-sm outline-none focus:border-primary">
            </div>
            <button type="submit" class="rounded-full bg-primary text-white px-6 py-2.5 font-semibold hover:bg-[#b8963e] transition-colors">Add Payment Method</button>
          </form>
        </div>`;

      // Bind
      $$('.dk-remove-pm').forEach(btn => btn.addEventListener('click', () => { PaymentMethods.remove(+btn.dataset.id); render(); }));
      $('#dk-add-pm-form')?.addEventListener('submit', e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        PaymentMethods.add({ type: fd.get('type'), label: fd.get('label'), detail: fd.get('detail') });
        render();
      });
    }
    render();
  }

  /* ===== HELP CENTER PAGE ===== */
  function initHelpCenterPage() {
    const container = $('#dk-help-center');
    if (!container) return;

    container.innerHTML = `
      <h2 class="text-2xl font-bold text-black mbe-6">Help Center</h2>
      <div class="grid md:grid-cols-2 gap-6 mbe-8">
        <div class="bg-white rounded-xl border border-gray-200 p-6 hover:shadow-lg transition-shadow">
          <i class="fa-solid fa-box text-3xl text-primary mbe-3"></i>
          <h3 class="font-bold text-black mbe-2">Track Your Order</h3>
          <p class="text-sm text-gray-500">View real-time status of your orders and deliveries.</p>
          <a href="${pagesPrefix}orders.html" class="text-primary text-sm font-semibold mbs-3 inline-block hover:underline">View Orders →</a>
        </div>
        <div class="bg-white rounded-xl border border-gray-200 p-6 hover:shadow-lg transition-shadow">
          <i class="fa-solid fa-rotate-left text-3xl text-primary mbe-3"></i>
          <h3 class="font-bold text-black mbe-2">Returns & Refunds</h3>
          <p class="text-sm text-gray-500">Easy returns within 7 days of purchase. No questions asked.</p>
        </div>
        <div class="bg-white rounded-xl border border-gray-200 p-6 hover:shadow-lg transition-shadow">
          <i class="fa-solid fa-credit-card text-3xl text-primary mbe-3"></i>
          <h3 class="font-bold text-black mbe-2">Payment Issues</h3>
          <p class="text-sm text-gray-500">Trouble with payments? We'll help you resolve it quickly.</p>
          <a href="${pagesPrefix}payment-methods.html" class="text-primary text-sm font-semibold mbs-3 inline-block hover:underline">Payment Methods →</a>
        </div>
        <div class="bg-white rounded-xl border border-gray-200 p-6 hover:shadow-lg transition-shadow">
          <i class="fa-solid fa-headset text-3xl text-primary mbe-3"></i>
          <h3 class="font-bold text-black mbe-2">Contact Support</h3>
          <p class="text-sm text-gray-500">Call us at +91 74608 33223 or email support@dukekart.com</p>
          <a href="${pagesPrefix}contact.html" class="text-primary text-sm font-semibold mbs-3 inline-block hover:underline">Contact Us →</a>
        </div>
      </div>
      <div class="bg-white rounded-xl border border-gray-200 p-6">
        <h3 class="font-bold text-black mbe-4">Frequently Asked Questions</h3>
        <div class="space-y-3">
          ${[
            ['How do I track my order?', 'You can track your order from the Orders page in your account. Each order shows its current status.'],
            ['What is the return policy?', 'We offer free returns within 7 days of purchase. Items must be in original condition.'],
            ['How long does delivery take?', 'Standard delivery takes 2-4 business days. Express delivery is available for select areas.'],
            ['Is Cash on Delivery available?', 'Yes! We accept Cash on Delivery as well as online payments.'],
            ['How do I cancel an order?', 'Contact our support team within 1 hour of placing the order for cancellation.']
          ].map(([q, a]) => `
            <details class="group border border-gray-200 rounded-lg">
              <summary class="flex items-center justify-between p-4 cursor-pointer text-sm font-semibold text-black hover:text-primary">
                ${q}
                <i class="fa-solid fa-chevron-down text-xs text-gray-400 transition-transform group-open:rotate-180"></i>
              </summary>
              <p class="px-4 pb-4 text-sm text-gray-500">${a}</p>
            </details>`).join('')}
        </div>
      </div>`;
  }

  /* ===== ADD TO CART BUTTON BINDINGS ===== */
  function bindAddButtons() {
    $$('[data-add-to-cart]').forEach(btn => {
      if (btn._dkBound) return;
      btn._dkBound = true;
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        Cart.addItem(btn.dataset.addToCart);
      });
    });
  }

  /* ===== HEADER AUTH STATE ===== */
  function updateHeaderAuth() {
    const user = Auth.getUser();
    $$('[data-auth-username]').forEach(el => {
      el.textContent = user ? user.name : 'Account';
    });
    // Update account links
    $$('a[href*="login.html"]').forEach(a => {
      if (user && !a.closest('nav')) {
        // Don't change login links in footer/nav, only account dropdown links
      }
    });
  }

  /* ===== HOMEPAGE: MAKE EXISTING PRODUCT CARDS WORK ===== */
  function linkExistingProducts() {
    const prods = getProds();
    // Build a map of image filename → product ID
    const imgMap = {};
    prods.forEach(p => {
      const fname = p.img.split('/').pop();
      if (fname) imgMap[fname] = p;
    });

    // Find all product cards that have product images and wire them up
    $$('img[src*="products/product-"]').forEach(img => {
      const fname = img.src.split('/').pop();
      const p = imgMap[fname];
      if (!p) return;

      // Find the product card container (walk up to find the card wrapper)
      const card = img.closest('[data-add-cart]')?.parentElement || img.closest('.group') || img.closest('div[class*="rounded"]');
      if (!card || card._dkLinked) return;
      card._dkLinked = true;

      // Make the entire card image clickable to product detail
      const imgWrapper = img.closest('a') || img.parentElement;
      if (imgWrapper && imgWrapper.tagName !== 'A') {
        imgWrapper.style.cursor = 'pointer';
        imgWrapper.addEventListener('click', e => {
          if (e.target.closest('[data-add-cart-trigger]') || e.target.closest('[data-add-cart-counter]')) return;
          window.location.href = (depth === 0 ? 'products/' : '../products/') + 'product-detail.html?id=' + p.id;
        });
      }

      // Wire up the Add to Cart button
      const addBtn = card.querySelector('[data-add-cart-trigger]');
      if (addBtn && !addBtn._dkBound) {
        addBtn._dkBound = true;
        addBtn.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          Cart.addItem(p.id);
        });
      }
    });
  }

  /* ===== INIT ===== */
  function init() {
    // Update cart badges on load
    Cart.updateBadges();
    updateHeaderAuth();

    // Page-specific init
    const path = window.location.pathname;
    const page = path.split('/').pop() || 'index.html';

    if (page === 'shop-filter-1.html' || page === 'shop-filter-2.html' || page === 'shop-filter-3.html') {
      initShopFilters();
    } else if (page === 'product-detail.html') {
      initProductDetail();
    } else if (page === 'cart.html') {
      initCartPage();
    } else if (page === 'checkout.html') {
      initCheckoutPage();
    } else if (page === 'orders.html') {
      initOrdersPage();
    } else if (page === 'all-categories.html') {
      initAllCategoriesPage();
    } else if (page === 'login.html') {
      initLoginPage();
    } else if (page === 'register.html') {
      initRegisterPage();
    } else if (page === 'account.html') {
      initAccountPage();
    } else if (page === 'payment-methods.html') {
      initPaymentMethodsPage();
    } else if (page === 'help-center.html') {
      initHelpCenterPage();
    }

    // Bind add-to-cart buttons everywhere
    bindAddButtons();

    // Link existing product cards on homepage and other static pages
    linkExistingProducts();

    // Convert header login button to link to login page
    $$('[data-dialog-open="login-modal"]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        if (Auth.isLoggedIn()) {
          window.location.href = pagesPrefix + 'account.html';
        } else {
          window.location.href = pagesPrefix + 'login.html';
        }
      });
      // Update text if logged in
      const user = Auth.getUser();
      if (user) {
        const textSpan = btn.querySelector('span:last-child');
        if (textSpan) textSpan.textContent = user.name;
      }
    });

    // Convert header cart button to link to cart page and add badge
    $$('[data-dialog-open="mini-cart-drawer"]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        window.location.href = pagesPrefix + 'cart.html';
      });
      // Add cart count badge
      const iconSpan = btn.querySelector('.relative');
      if (iconSpan) {
        const count = Cart.getCount();
        const badge = document.createElement('span');
        badge.setAttribute('data-cart-count', '');
        badge.className = 'absolute -top-1 -right-1 flex items-center justify-center min-w-[18px] h-[18px] rounded-full bg-primary text-white text-[10px] font-bold';
        badge.textContent = count;
        badge.style.display = count > 0 ? '' : 'none';
        iconSpan.appendChild(badge);
      }
    });

    // Logout buttons
    $$('.dk-logout-btn').forEach(btn => btn.addEventListener('click', () => Auth.logout()));
  }

  // Run when DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Expose for external use
  window.DK = { Auth, Cart, Orders, PaymentMethods, findProd, getCats, getProds };
})();

/* header search + category menu links */
(function () {
  const root = /\/(pages|products)\//.test(location.pathname) ? '../' : '';
  const shop = root + 'pages/shop-filter-1.html';
  const slug = s => { s = s.toLowerCase(); const m = [['spice','spices'],['honey','honey'],['dry fruit','dry-fruits'],['seed','seeds'],['mutton','mutton'],['chicken','chicken'],['dairy','dairy-eggs'],['meat','meat-seafood'],['baker','bakery'],['beverage','beverages'],['tea','beverages'],['snack','snacks-pantry'],['canned','snacks-pantry'],['ice cream','frozen-foods'],['frozen','frozen-foods'],['personal','personal-care']].find(x => s.includes(x[0])); return m ? m[1] : ''; };
  document.addEventListener('submit', e => {
    const f = e.target.closest('form[role="search"]'); if (!f) return;
    e.preventDefault();
    const q = (f.querySelector('input') || {}).value || '';
    const c = slug((f.querySelector('[data-menu-dropdown-value]') || {}).textContent || '');
    location.href = shop + '?q=' + encodeURIComponent(q.trim()) + (c ? '&cat=' + c : '');
  }, true);
  document.querySelectorAll('form[role="search"]').forEach(f => f.addEventListener('click', e => {
    if (e.target.closest('.fa-magnifying-glass, [type="submit"]')) { e.preventDefault(); f.requestSubmit(); }
  }));
  document.querySelectorAll('form[role="search"] input').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); i.form.requestSubmit(); } }));
  document.querySelectorAll('nav[aria-label="Product categories"] a[href*="shop-filter"]').forEach(a => {
    const li = a.closest('li');
    const c = slug((li && li.querySelector('a') || a).textContent);
    if (c) a.href = shop + '?cat=' + c;
  });
})();
/* keep category dropdowns from being clipped on desktop */
if (window.innerWidth >= 1024) document.querySelectorAll('[data-category-nav-track]').forEach(t => t.style.setProperty('overflow', 'visible', 'important'));

/* v3: photos, product sliders, mobile header */
(function () {
  const root = /\/(pages|products)\//.test(location.pathname) ? '../' : '';
  const ids = { spices: 'Nihdo084Yos', 'dairy-eggs': 'c6TKtsi8C1k', honey: 'nesUgwNX3u4', 'dry-fruits': 'yB8Aq3nMWs8', seeds: '2r8BzVYZIeo', mutton: 'J88no2vCrTs', chicken: 'pNcFMdEe09Q' };
  const keys = Object.keys(ids), cats = window.DK_CATEGORIES || [], prods = window.DK_PRODUCTS || [];
  const photo = k => 'https://unsplash.com/photos/' + ids[k] + '/download?force=true&w=900';
  let n = 0;
  const swap = img => {
    const src = img.getAttribute('src') || '';
    if (img.dataset.dk || src.startsWith('http')) return;
    const c = src.match(/cats\/([\w-]+)\.png/), b = /images\/(home|hero|banners)\//.test(src);
    let k = c ? c[1] : null;
    if (!k && /about\.html/.test(location.pathname) && img.closest('main') && !/brands|icons|logo/.test(src)) k = keys[n++ % 7];
    if (!b && (!k || !ids[k])) return;
    img.dataset.dk = 1;
    if (k && ids[k]) {
      img.removeAttribute('srcset');
      img.onerror = () => { img.onerror = null; img.src = src; };
      img.src = photo(k);
    }
    if (b && !img.matches('[aria-hidden="true"]')) {
      let card = img.parentElement;
      while (card && !card.querySelector('h1,h2,h3')) card = card.parentElement;
      if (card && !card.matches('main,section,body,.swiper-wrapper') && !card.closest('.about-hero, .dk-own')) {
        card.classList.add('dk-card');
        [...card.children].find(x => x.contains(img)).classList.add('dk-pic');
      }
    }
  };
  /* product sliders show only current categories (runs before Swiper starts) */
  let i = 0;
  document.querySelectorAll('main .swiper-slide').forEach(s => {
    if (!s.textContent.includes('₹') || s.querySelector('h1,h2') || !prods.length) return;
    const p = prods[(i++ * 5) % prods.length], href = root + 'products/product-detail.html?id=' + p.id;
    s.innerHTML = `<a class="dk-prod" href="${href}"><img src="${root}${p.img}" alt="${p.name}"><span>${(cats.find(c => c.slug === p.cat) || {}).name}</span><b>${p.name}</b><strong>₹${p.price}</strong></a>`;
  });
  document.querySelectorAll('img').forEach(swap);
  new MutationObserver(() => document.querySelectorAll('img:not([data-dk])').forEach(swap)).observe(document.body, { childList: true, subtree: true });
  document.querySelectorAll('a,button').forEach(a => { if (/^\s*\d*\s*Compare\s*\d*\s*$/.test(a.textContent)) a.remove(); });
  document.querySelectorAll('body nav.fixed.bottom-0').forEach(x => x.remove());
  const links = [['Home', 'index.html'], ['About Us', 'pages/about.html'], ['Shop', 'pages/shop-filter-1.html'], ['All Categories', 'pages/all-categories.html'], ['Best Discounts', 'pages/promotions.html'], ['Contact', 'pages/contact.html'], ['Cart', 'pages/cart.html']]
    .map(l => `<a href="${root}${l[1]}">${l[0]}</a>`).join('');
  const catLinks = cats.map(c => `<a href="${root}pages/shop-filter-1.html?cat=${c.slug}">${c.name}</a>`).join('');
  document.querySelectorAll('[data-mobile-menu-nav]').forEach(m => m.innerHTML = `<div class="dk-menu">${links}<h4>Categories</h4>${catLinks}</div>`);
  document.querySelectorAll('nav[aria-label="Product categories"]:not(:has(.dk-cats))').forEach(m => { if (m.closest('[data-mobile-menu-nav], dialog, aside')) m.innerHTML = `<div class="dk-menu">${catLinks}</div>`; });
  const dlg = document.createElement('dialog');
  dlg.className = 'dk-search';
  dlg.innerHTML = `<form action="${root}pages/shop-filter-1.html"><input name="q" type="search" placeholder="Search products" aria-label="Search products"><button>Search</button></form><div class="dk-menu">${catLinks}</div><button type="button" class="dk-x">Close</button>`;
  document.body.appendChild(dlg);
  dlg.querySelector('.dk-x').onclick = () => dlg.close();
  const head = document.querySelector('header .container-header.lg\\:hidden');
  const acct = head && head.querySelector('.fa-user');
  if (acct) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'dk-sbtn'; btn.setAttribute('aria-label', 'Search');
    btn.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i>';
    btn.onclick = () => dlg.showModal();
    const a = acct.closest('a,button'); a.parentElement.insertBefore(btn, a);
    head.querySelectorAll('form[role="search"]').forEach(f => f.style.display = 'none');
  }
})();
document.querySelectorAll('.dk-cats').forEach(u => { if (!u.closest('header')) u.classList.add('dk-list'); });

/* mobile: collapse shop filters so products show first */
function dkFilterToggle() { document.querySelectorAll('.dk-clear').forEach(c => {
  const aside = c.parentElement, btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'dk-ftoggle'; btn.textContent = 'Show filters';
  btn.setAttribute('aria-expanded', 'false');
  btn.onclick = () => {
    const open = aside.classList.toggle('dk-open');
    btn.setAttribute('aria-expanded', open);
    btn.textContent = open ? 'Hide filters' : 'Show filters';
  };
  aside.before(btn); aside.classList.add('dk-filters');
}); }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', dkFilterToggle); else dkFilterToggle();
