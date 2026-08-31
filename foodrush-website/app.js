// ===== FoodRush — shared app logic =====
(function(){

  // Backend admin API — update this when the backend is deployed to a real domain.
  // If the backend isn't reachable, the site automatically falls back to the
  // built-in menu data from data.js, so it still works standalone.
  var BACKEND_URL = 'http://localhost:4000';

  function imgUrl(item){
    var key = (typeof item === 'string') ? item : item.img;
    if(!key) return '';
    if(key.indexOf('http://') === 0 || key.indexOf('https://') === 0 || key.indexOf('data:') === 0) return key;
    if(REAL[key]) return REAL[key];
    return 'https://commons.wikimedia.org/wiki/Special:FilePath/' + key;
  }

  /* ---------------- Live menu loader (backend API, with static fallback) ---------------- */
  function loadMenuData(){
    return fetch(BACKEND_URL + '/api/menu', {mode:'cors'})
      .then(function(res){
        if(!res.ok) throw new Error('bad response');
        return res.json();
      })
      .then(function(rows){
        if(!Array.isArray(rows) || rows.length === 0) throw new Error('empty menu');
        menuData = rows.map(function(r){
          return {
            cat: r.category,
            name: r.name,
            price: r.price || 0,
            desc: r.description || undefined,
            tag: r.tag || undefined,
            img: r.imagePath ? (BACKEND_URL + r.imagePath) : undefined,
            real: !!r.imagePath,
            special: !!r.isSpecial,
            isNew: !!r.isNew,
            soldOut: !!r.isSoldOut
          };
        });
        console.log('FoodRush: loaded live menu from backend (' + menuData.length + ' items).');
      })
      .catch(function(err){
        console.log('FoodRush: backend not reachable, using built-in menu data. (' + err.message + ')');
      });
  }
  function tagLabel(tag){ return {spicy:'Spicy', cheese:'Cheese', fresh:'Fresh'}[tag] || ''; }
  function priceLabel(item){
    return item.price && item.price > 0 ? ('Rs ' + item.price.toLocaleString()) : 'Ask price';
  }

  /* ================= CART SYSTEM (localStorage-backed) ================= */
  var CART_KEY = 'foodrush_cart_v1';

  function cartId(item){ return item.id !== undefined && item.id !== null ? ('db-' + item.id) : ('name-' + item.name); }

  function getCart(){
    try {
      var raw = localStorage.getItem(CART_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch(e){ return []; }
  }
  function saveCart(cart){
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch(e){}
    updateCartCount();
  }
  function cartCount(){
    return getCart().reduce(function(sum, i){ return sum + i.quantity; }, 0);
  }
  function cartTotal(){
    return getCart().reduce(function(sum, i){ return sum + i.price * i.quantity; }, 0);
  }

  function addToCart(item){
    var id = cartId(item);
    var cart = getCart();
    var existing = cart.find(function(c){ return c.id === id; });
    if(existing) existing.quantity += 1;
    else cart.push({ id: id, dbId: item.id || null, name: item.name, price: item.price, img: item.real ? imgUrl(item) : '', quantity: 1 });
    saveCart(cart);
  }
  function changeQty(id, delta){
    var cart = getCart();
    var row = cart.find(function(c){ return c.id === id; });
    if(!row) return;
    row.quantity += delta;
    if(row.quantity <= 0) cart = cart.filter(function(c){ return c.id !== id; });
    saveCart(cart);
    renderCartPanel();
  }
  function removeFromCart(id){
    saveCart(getCart().filter(function(c){ return c.id !== id; }));
    renderCartPanel();
  }
  function clearCart(){ saveCart([]); }

  function updateCartCount(){
    document.querySelectorAll('.cart-count').forEach(function(el){
      var n = cartCount();
      el.textContent = n;
      el.classList.toggle('hide', n === 0);
    });
  }

  function cartButtonHtml(item){
    if(item.soldOut) return '';
    if(!item.price || item.price <= 0) return '';
    return '<button type="button" class="add-cart-btn" data-cart-add>+ Add to cart</button>';
  }
  function wireCartButton(card, item){
    var btn = card.querySelector('[data-cart-add]');
    if(!btn) return;
    btn.addEventListener('click', function(e){
      e.stopPropagation();
      addToCart(item);
      btn.textContent = 'Added ✓';
      btn.classList.add('added');
      setTimeout(function(){ btn.textContent = '+ Add to cart'; btn.classList.remove('added'); }, 1100);
    });
  }

  function renderCartPanel(){
    var itemsEl = document.getElementById('cartItems');
    var footerEl = document.getElementById('cartFooter');
    if(!itemsEl) return;
    var cart = getCart();
    if(cart.length === 0){
      itemsEl.innerHTML = '<div class="cart-empty">Your cart is empty.<br>Add something tasty from the menu!</div>';
      if(footerEl) footerEl.style.display = 'none';
      return;
    }
    if(footerEl) footerEl.style.display = '';
    itemsEl.innerHTML = '';
    cart.forEach(function(row){
      var div = document.createElement('div');
      div.className = 'cart-item';
      div.innerHTML =
        (row.img ? '<img src="' + row.img + '" alt="">' : '<div class="cart-item-img-placeholder" style="width:52px;height:52px;border-radius:10px;background:var(--surface-2);flex:0 0 auto;"></div>') +
        '<div class="cart-item-info">' +
          '<div class="cart-item-name">' + row.name + '</div>' +
          '<div class="cart-item-price mono">Rs ' + row.price.toLocaleString() + '</div>' +
          '<div class="qty-controls">' +
            '<button data-dec>&minus;</button><span>' + row.quantity + '</span><button data-inc>+</button>' +
            '<button class="cart-item-remove" data-remove>Remove</button>' +
          '</div>' +
        '</div>';
      div.querySelector('[data-inc]').addEventListener('click', function(){ changeQty(row.id, 1); });
      div.querySelector('[data-dec]').addEventListener('click', function(){ changeQty(row.id, -1); });
      div.querySelector('[data-remove]').addEventListener('click', function(){ removeFromCart(row.id); });
      itemsEl.appendChild(div);
    });
    var subtotalEl = document.getElementById('cartSubtotal');
    if(subtotalEl) subtotalEl.textContent = 'Rs ' + cartTotal().toLocaleString();
  }

  function initCart(){
    var overlay = document.createElement('div');
    overlay.className = 'cart-overlay';
    document.body.appendChild(overlay);

    var panel = document.createElement('div');
    panel.className = 'cart-panel';
    panel.innerHTML =
      '<div class="cart-head"><b>Your Cart</b><button class="cart-close" aria-label="Close cart">&times;</button></div>' +
      '<div class="cart-items" id="cartItems"></div>' +
      '<div class="cart-footer" id="cartFooter">' +
        '<div class="cart-subtotal"><span>Subtotal</span><span id="cartSubtotal" class="mono">Rs 0</span></div>' +
        '<a href="order.html" class="btn-primary">Go to Checkout</a>' +
      '</div>';
    document.body.appendChild(panel);

    function openCart(){ renderCartPanel(); overlay.classList.add('open'); panel.classList.add('open'); }
    function closeCart(){ overlay.classList.remove('open'); panel.classList.remove('open'); }

    document.querySelectorAll('.cart-btn').forEach(function(btn){
      btn.addEventListener('click', openCart);
    });
    panel.querySelector('.cart-close').addEventListener('click', closeCart);
    overlay.addEventListener('click', closeCart);

    updateCartCount();
  }

  /* ================= END CART SYSTEM ================= */

  /* ---------------- Reveal-on-scroll (shared observer) ---------------- */
  var observer = new IntersectionObserver(function(entries){
    entries.forEach(function(entry){
      if(entry.isIntersecting){
        entry.target.classList.add('in');
        observer.unobserve(entry.target);
      }
    });
  }, {threshold:0.12});

  function observeAll(selector){
    document.querySelectorAll(selector).forEach(function(el){ observer.observe(el); });
  }

  /* ---------------- Lightbox for image / video zoom ---------------- */
  var lightbox, lightboxInner;
  function initLightbox(){
    lightbox = document.createElement('div');
    lightbox.className = 'lightbox';
    lightbox.innerHTML = '<button class="lightbox-close" aria-label="Close">&times;</button><div class="lightbox-inner"></div>';
    document.body.appendChild(lightbox);
    lightboxInner = lightbox.querySelector('.lightbox-inner');
    lightbox.addEventListener('click', function(e){
      if(e.target === lightbox || e.target.classList.contains('lightbox-close')) closeLightbox();
    });
    document.addEventListener('keydown', function(e){ if(e.key === 'Escape') closeLightbox(); });
  }
  function openLightbox(src, isVideo){
    lightboxInner.innerHTML = isVideo
      ? '<video src="' + src + '" controls autoplay playsinline></video>'
      : '<img src="' + src + '" alt="">';
    lightbox.classList.add('open');
  }
  function closeLightbox(){
    lightbox.classList.remove('open');
    lightboxInner.innerHTML = '';
  }

  /* ---------------- Menu grid renderer (only items with a real photo) ---------------- */
  function badgesHtml(item){
    var b = '';
    if(item.soldOut) b += '<span class="card-badge badge-soldout">Sold Out</span>';
    else if(item.isNew) b += '<span class="card-badge badge-new">New</span>';
    else if(item.special) b += '<span class="card-badge badge-popular">Popular</span>';
    return b ? ('<div class="card-badges">' + b + '</div>') : '';
  }

  function renderMenuGrid(containerId, opts){
    opts = opts || {};
    var grid = document.getElementById(containerId);
    if(!grid) return;
    var data = menuData.filter(function(i){ return i.real === true; });
    if(opts.onlySpecial) data = data.filter(function(i){ return i.special; });
    data.forEach(function(item){
      var card = document.createElement('div');
      card.className = 'item-card' + (item.soldOut ? ' is-soldout' : '');
      card.setAttribute('data-cat', item.cat);
      card.setAttribute('data-name', item.name.toLowerCase());
      card.innerHTML =
        '<div class="thumb">' + badgesHtml(item) + '<img src="' + imgUrl(item) + '" alt="' + item.name + '" loading="lazy"></div>' +
        '<div class="item-body">' +
          '<div class="item-top">' +
            '<div class="item-name">' + item.name + '</div>' +
            '<div class="item-price mono">' + priceLabel(item) + '</div>' +
          '</div>' +
          (item.desc ? '<div class="item-desc">' + item.desc + '</div>' : '') +
          (item.tag ? '<span class="item-tag tag-' + item.tag + '">' + tagLabel(item.tag) + '</span>' : '') +
          cartButtonHtml(item) +
        '</div>';
      card.querySelector('.thumb').addEventListener('click', function(){
        if(!item.soldOut) openLightbox(imgUrl(item), false);
      });
      wireCartButton(card, item);
      grid.appendChild(card);
      observer.observe(card);
    });

    if(opts.withFilter){
      var pills = document.querySelectorAll('.pill');
      pills.forEach(function(pill){
        pill.addEventListener('click', function(){
          pills.forEach(function(p){ p.classList.remove('active'); });
          pill.classList.add('active');
          var cat = pill.getAttribute('data-cat');
          var searchInput = document.getElementById('menuSearch');
          if(searchInput) searchInput.value = '';
          document.querySelectorAll('#' + containerId + ' .item-card').forEach(function(card){
            var show = (cat === 'all' || card.getAttribute('data-cat') === cat);
            card.style.display = show ? '' : 'none';
          });
          document.querySelectorAll('#textMenuList .text-menu-group').forEach(function(grp){
            var show = (cat === 'all' || grp.getAttribute('data-cat') === cat);
            grp.style.display = show ? '' : 'none';
          });
        });
      });
    }
  }

  /* ---------------- Menu search (photo cards + text list) ---------------- */
  function initMenuSearch(){
    var input = document.getElementById('menuSearch');
    if(!input) return;
    var noResults = document.getElementById('noResults');
    input.addEventListener('input', function(){
      var q = input.value.trim().toLowerCase();
      if(q){
        document.querySelectorAll('.pill').forEach(function(p){ p.classList.remove('active'); });
      }
      var visibleCount = 0;
      document.querySelectorAll('#menuGrid .item-card').forEach(function(card){
        var show = !q || card.getAttribute('data-name').indexOf(q) !== -1;
        card.style.display = show ? '' : 'none';
        if(show) visibleCount++;
      });
      document.querySelectorAll('#textMenuList .text-menu-row').forEach(function(row){
        var show = !q || row.getAttribute('data-name').indexOf(q) !== -1;
        row.style.display = show ? '' : 'none';
        if(show) visibleCount++;
      });
      document.querySelectorAll('#textMenuList .text-menu-group').forEach(function(grp){
        var anyVisible = grp.querySelectorAll('.text-menu-row:not([style*="display: none"])').length > 0;
        grp.style.display = (!q || anyVisible) ? '' : 'none';
      });
      if(noResults) noResults.style.display = (q && visibleCount === 0) ? 'block' : 'none';
    });
  }

  /* ---------------- Text-only list for items without a real photo ---------------- */
  function renderTextMenu(containerId){
    var el = document.getElementById(containerId);
    if(!el) return;
    var data = menuData.filter(function(i){ return i.real !== true; });
    var byCat = {};
    data.forEach(function(item){
      (byCat[item.cat] = byCat[item.cat] || []).push(item);
    });
    var labels = {rolls:'Rolls & wraps', burgers:'Burgers', pizza:'Pizza specials', sides:'Sides & others'};
    Object.keys(byCat).forEach(function(cat){
      var group = document.createElement('div');
      group.className = 'text-menu-group reveal';
      group.setAttribute('data-cat', cat);
      var rows = byCat[cat].map(function(item){
        var addBtn = (!item.soldOut && item.price > 0) ? ('<button type="button" class="tm-add-btn" data-tm-add="' + item.name.replace(/"/g,'&quot;') + '">+ Add</button>') : '';
        return '<li class="text-menu-row" data-name="' + item.name.toLowerCase() + '">' +
               '<span class="tm-name">' + item.name + (item.desc ? ' <em>(' + item.desc + ')</em>' : '') + '</span>' +
               '<span style="display:flex; align-items:center;"><span class="tm-price mono">' + priceLabel(item) + '</span>' + addBtn + '</span>' +
               '</li>';
      }).join('');
      group.innerHTML = '<h4>' + (labels[cat] || cat) + '</h4><ul class="text-menu-list">' + rows + '</ul>';
      el.appendChild(group);
      observer.observe(group);
    });

    el.addEventListener('click', function(e){
      var btn = e.target.closest('[data-tm-add]');
      if(!btn) return;
      var name = btn.getAttribute('data-tm-add');
      var item = menuData.find(function(i){ return i.name === name; });
      if(!item) return;
      addToCart(item);
      var original = btn.textContent;
      btn.textContent = 'Added ✓';
      setTimeout(function(){ btn.textContent = original; }, 1100);
    });
  }

  /* ---------------- Special / featured cards renderer ---------------- */
  function renderSpecials(containerId, limit){
    var grid = document.getElementById(containerId);
    if(!grid) return;
    var data = menuData.filter(function(i){ return i.special; });
    if(limit) data = data.slice(0, limit);
    data.forEach(function(item){
      var card = document.createElement('div');
      card.className = 'special-card reveal';
      var mediaHtml = '<img src="' + imgUrl(item) + '" alt="' + item.name + '" loading="lazy">';
      if(item.video && REAL[item.video]){
        mediaHtml = '<video src="' + REAL[item.video] + '" muted loop autoplay playsinline></video>';
      }
      card.innerHTML =
        '<div class="thumb">' + mediaHtml + '</div>' +
        '<div class="special-body">' +
          '<span class="special-badge">' + (item.isNew ? 'New' : 'Fan favourite') + '</span>' +
          '<h3>' + item.name + '</h3>' +
          (item.desc ? '<div class="item-desc">' + item.desc + '</div>' : '') +
          '<div class="item-price mono">' + priceLabel(item) + '</div>' +
        '</div>';
      card.querySelector('.thumb').addEventListener('click', function(){
        if(item.video && REAL[item.video]) openLightbox(REAL[item.video], true);
        else openLightbox(imgUrl(item), false);
      });
      grid.appendChild(card);
      observer.observe(card);
    });
  }

  /* ---------------- Gallery renderer (real photos + videos, no stock/no posters) ---------------- */
  function renderGallery(containerId){
    var el = document.getElementById(containerId);
    if(!el) return;

    var items = [];
    
    menuData.filter(function(i){ return i.real; }).forEach(function(item){
      items.push({type:'photo', src:imgUrl(item), tag:item.name});
    });
    items.push({type:'video', src:'video-3d-1.mp4', tag:'3D Cinematic'});
    items.push({type:'video', src:'video-3d-2.mp4', tag:'3D Cinematic'});

    items.forEach(function(it){
      var card = document.createElement('div');
      card.className = 'gallery-item';
      card.setAttribute('data-type', it.type);
      if(it.type === 'video'){
        card.innerHTML = '<video src="' + it.src + '" muted loop autoplay playsinline></video><span class="play">&#9654;</span><span class="gtag">' + it.tag + '</span>';
      } else {
        card.innerHTML = '<img src="' + it.src + '" alt="' + it.tag + '" loading="lazy"><span class="gtag">' + it.tag + '</span>';
      }
      card.addEventListener('click', function(){ openLightbox(it.src, it.type === 'video'); });
      el.appendChild(card);
      observer.observe(card);
    });

    var tabs = document.querySelectorAll('.gallery-tabs .pill');
    tabs.forEach(function(tab){
      tab.addEventListener('click', function(){
        tabs.forEach(function(t){ t.classList.remove('active'); });
        tab.classList.add('active');
        var type = tab.getAttribute('data-type');
        document.querySelectorAll('#' + containerId + ' .gallery-item').forEach(function(card){
          var show = (type === 'all' || card.getAttribute('data-type') === type);
          card.style.display = show ? '' : 'none';
        });
      });
    });
  }

  /* ---------------- Flavours renderer ---------------- */
  function renderFlavours(containerId, list, special){
    var el = document.getElementById(containerId);
    if(!el) return;
    list.forEach(function(f){
      var div = document.createElement('div');
      div.className = 'flavour' + (special ? ' special' : '');
      div.innerHTML = '<h4>' + f[0] + '</h4><p>' + f[1] + '</p>';
      el.appendChild(div);
    });
  }

  /* ---------------- Deals renderer ---------------- */
  function renderDeals(containerId){
    var el = document.getElementById(containerId);
    if(!el) return;
    deals.forEach(function(d){
      var card = document.createElement('div');
      card.className = 'deal-card reveal';
      card.innerHTML =
        '<div class="deal-thumb"><img src="' + imgUrl(d.img) + '" alt="' + d.name + '"></div>' +
        '<div class="deal-body">' +
          '<span class="deal-badge">' + d.badge + '</span>' +
          '<h3>' + d.name + '</h3>' +
          '<ul class="deal-list">' + d.items.map(function(i){ return '<li>' + i + '</li>'; }).join('') + '</ul>' +
          '<div class="deal-note">Call for current pricing</div>' +
        '</div>';
      el.appendChild(card);
      observer.observe(card);
    });
  }

  /* ---------------- FAQ renderer ---------------- */
  function renderFAQ(containerId){
    var el = document.getElementById(containerId);
    if(!el) return;
    faqData.forEach(function(f){
      var item = document.createElement('div');
      item.className = 'faq-item reveal';
      item.innerHTML =
        '<div class="faq-q"><span>' + f.q + '</span><span class="plus">+</span></div>' +
        '<div class="faq-a"><p>' + f.a + '</p></div>';
      var q = item.querySelector('.faq-q');
      var a = item.querySelector('.faq-a');
      q.addEventListener('click', function(){
        var isOpen = item.classList.contains('open');
        document.querySelectorAll('#' + containerId + ' .faq-item.open').forEach(function(other){
          other.classList.remove('open');
          other.querySelector('.faq-a').style.maxHeight = null;
        });
        if(!isOpen){
          item.classList.add('open');
          a.style.maxHeight = a.scrollHeight + 'px';
        }
      });
      el.appendChild(item);
      observer.observe(item);
    });
  }

  /* ---------------- Nav: active link + mobile toggle ---------------- */
  function initNav(){
    var page = document.body.getAttribute('data-page');
    document.querySelectorAll('.navlinks a, .mobile-nav a').forEach(function(a){
      if(a.getAttribute('data-page') === page) a.classList.add('active');
    });
    var burger = document.querySelector('.hamburger');
    var mobileNav = document.querySelector('.mobile-nav');
    if(burger && mobileNav){
      burger.addEventListener('click', function(){ mobileNav.classList.toggle('open'); });
      mobileNav.querySelectorAll('a').forEach(function(a){
        a.addEventListener('click', function(){ mobileNav.classList.remove('open'); });
      });
    }
  }

  /* ---------------- Floating call button ---------------- */
  function initFloatingCall(){
    var a = document.createElement('a');
    a.className = 'floating-call';
    a.href = 'tel:' + BUSINESS.phone;
    a.setAttribute('aria-label', 'Call to order');
    a.innerHTML = '&#128222;';
    document.body.appendChild(a);
  }

  /* ---------------- Chatbot ---------------- */
  function findPriceAnswer(text){
    var t = text.toLowerCase();
    var best = null;
    menuData.forEach(function(item){
      var name = item.name.toLowerCase();
      if(t.indexOf(name) !== -1 || name.split(' ').some(function(w){ return w.length > 3 && t.indexOf(w) !== -1; })){
        if(!best || name.length > best.name.length) best = item;
      }
    });
    if(best){
      return best.name + ' costs ' + priceLabel(best) + (best.desc ? (' (' + best.desc + ')') : '') + '. Call ' + BUSINESS.phoneDisplay + ' to order.';
    }
    return null;
  }

  function findFAQAnswer(text){
    var t = text.toLowerCase();
    var map = [
      [['hour','time','open','close'], 'We are open every day and close at 12 AM (midnight).'],
      [['location','address','where'], 'We are located at: ' + BUSINESS.address + '.'],
      [['deliver','pickup'], 'Call us to confirm your order — ' + BUSINESS.phoneDisplay + ' — our team will let you know delivery and pickup options.'],
      [['payment','cash','card'], 'Right now we only accept cash payments.'],
      [['deal','combo','party'], 'We have the Bacha Party Deal and the Super Deal — check the Specials page.'],
      [['contact','email','phone','number'], 'Call: ' + BUSINESS.phoneDisplay + ' · Email: ' + BUSINESS.email + '.'],
      [['pizza size','size'], 'Every pizza flavour comes in 7 inch, 10 inch, and 13 inch sizes.']
    ];
    for(var i=0;i<map.length;i++){
      if(map[i][0].some(function(k){ return t.indexOf(k) !== -1; })) return map[i][1];
    }
    return null;
  }

  function botReply(text){
    var priceAns = findPriceAnswer(text);
    if(priceAns) return priceAns;
    var faqAns = findFAQAnswer(text);
    if(faqAns) return faqAns;
    return 'I don\'t have an exact answer for that — please call us at ' + BUSINESS.phoneDisplay + ' and our team will help right away!';
  }

  function initChatbot(){
    var bubble = document.createElement('button');
    bubble.className = 'chat-bubble';
    bubble.innerHTML = '&#128172;';
    bubble.setAttribute('aria-label', 'Open chat assistant');
    document.body.appendChild(bubble);

    var panel = document.createElement('div');
    panel.className = 'chat-panel';
    panel.innerHTML =
      '<div class="chat-head"><span class="dot"></span><div><b>FoodRush Assistant</b><br><span>Menu, prices &amp; FAQs</span></div></div>' +
      '<div class="chat-body" id="chatBody"></div>' +
      '<div class="chat-suggestions">' +
        '<button data-q="Firecracker Burger price?">Firecracker Burger price?</button>' +
        '<button data-q="What time do you close?">Timing?</button>' +
        '<button data-q="Do you have a party deal?">Party deal?</button>' +
      '</div>' +
      '<div class="chat-input-row"><input type="text" id="chatInput" placeholder="Type your question..."><button id="chatSend" aria-label="Send">&#10148;</button></div>';
    document.body.appendChild(panel);

    var body = panel.querySelector('#chatBody');
    function addMsg(text, who){
      var m = document.createElement('div');
      m.className = 'msg ' + who;
      m.textContent = text;
      body.appendChild(m);
      body.scrollTop = body.scrollHeight;
    }
    addMsg('Hi! Ask me about any item\'s price, our timing, or anything else. 🍔🍕', 'bot');

    bubble.addEventListener('click', function(){ panel.classList.toggle('open'); });

    var input = panel.querySelector('#chatInput');
    var send = panel.querySelector('#chatSend');
    function submit(){
      var val = input.value.trim();
      if(!val) return;
      addMsg(val, 'user');
      input.value = '';
      setTimeout(function(){ addMsg(botReply(val), 'bot'); }, 350);
    }
    send.addEventListener('click', submit);
    input.addEventListener('keydown', function(e){ if(e.key === 'Enter') submit(); });
    panel.querySelectorAll('.chat-suggestions button').forEach(function(btn){
      btn.addEventListener('click', function(){
        input.value = btn.getAttribute('data-q');
        submit();
      });
    });
  }

  /* ---------------- Populate static data-real / business placeholders ---------------- */
  function hydrateStatic(){
    document.querySelectorAll('[data-real]').forEach(function(el){
      var key = el.getAttribute('data-real');
      if(REAL[key]) el.src = REAL[key];
    });
    document.querySelectorAll('[data-bg]').forEach(function(el){
      var key = el.getAttribute('data-bg');
      if(REAL[key]) el.style.backgroundImage = 'linear-gradient(180deg, rgba(23,19,15,0.35), rgba(23,19,15,0.92)), url(' + REAL[key] + ')';
    });
    document.querySelectorAll('[data-biz]').forEach(function(el){
      var key = el.getAttribute('data-biz');
      if(BUSINESS[key] !== undefined) el.textContent = BUSINESS[key];
    });
    document.querySelectorAll('[data-tel]').forEach(function(el){ el.setAttribute('href', 'tel:' + BUSINESS.phone); });
    document.querySelectorAll('[data-mailto]').forEach(function(el){ el.setAttribute('href', 'mailto:' + BUSINESS.email); });
    document.querySelectorAll('[data-biz-href]').forEach(function(el){
      var key = el.getAttribute('data-biz-href');
      if(BUSINESS[key] !== undefined) el.setAttribute('href', BUSINESS[key]);
    });
  }

  /* ---------------- Contact form (WhatsApp primary, mailto fallback — no backend needed) ---------------- */
  function initContactForm(){
    var form = document.getElementById('contactForm');
    if(!form) return;
    var emailBtn = document.getElementById('cf-email-btn');

    function getFields(){
      return {
        name: form.querySelector('#cf-name').value.trim(),
        phone: form.querySelector('#cf-phone').value.trim(),
        msg: form.querySelector('#cf-message').value.trim()
      };
    }

    form.addEventListener('submit', function(e){
      e.preventDefault();
      var f = getFields();
      var text = 'Hi FoodRush! My name is ' + f.name + ' (' + f.phone + ').\n\n' + f.msg;
      window.open('https://wa.me/' + BUSINESS.whatsapp + '?text=' + encodeURIComponent(text), '_blank');
    });

    if(emailBtn){
      emailBtn.addEventListener('click', function(){
        var f = getFields();
        var subject = encodeURIComponent('Website enquiry from ' + (f.name || 'a customer'));
        var body = encodeURIComponent('Name: ' + f.name + '\nPhone: ' + f.phone + '\n\n' + f.msg);
        window.location.href = 'mailto:' + BUSINESS.email + '?subject=' + subject + '&body=' + body;
      });
    }
  }

  /* ---------------- Table reservation ---------------- */
  function initReservation(){
    var form = document.getElementById('reservationForm');
    if(!form) return;

    var errorEl = document.getElementById('reservationError');
    var successEl = document.getElementById('reservationSuccess');
    var submitBtn = document.getElementById('reservationSubmitBtn');

    // Default the date picker to today, and don't allow past dates
    var dateInput = document.getElementById('rv-date');
    var today = new Date().toISOString().split('T')[0];
    dateInput.min = today;
    dateInput.value = today;

    form.addEventListener('submit', function(e){
      e.preventDefault();
      errorEl.style.display = 'none';

      var name = document.getElementById('rv-name').value.trim();
      var phone = document.getElementById('rv-phone').value.trim();
      var date = document.getElementById('rv-date').value;
      var time = document.getElementById('rv-time').value;
      var party = document.getElementById('rv-party').value;
      var notes = document.getElementById('rv-notes').value.trim();

      if(!name || !phone || !date || !time){ errorEl.textContent = 'Please fill in your name, phone, date, and time.'; errorEl.style.display = 'block'; return; }

      var payload = { customerName: name, phone: phone, date: date, time: time, partySize: Number(party) || 1, notes: notes || null };

      submitBtn.disabled = true;
      submitBtn.textContent = 'Reserving...';

      fetch(BACKEND_URL + '/api/reservations', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload)
      })
      .then(function(res){
        if(!res.ok) throw new Error('reservation failed');
        return res.json();
      })
      .then(function(){
        form.style.display = 'none';
        successEl.style.display = 'block';
      })
      .catch(function(){
        // Backend unreachable — fall back to WhatsApp so the reservation is never lost
        var text = 'New table reservation request:\n\nName: ' + name + '\nPhone: ' + phone +
          '\nDate: ' + date + '\nTime: ' + time + '\nParty size: ' + party +
          (notes ? ('\nNotes: ' + notes) : '');
        window.open('https://wa.me/' + BUSINESS.whatsapp + '?text=' + encodeURIComponent(text), '_blank');
        form.style.display = 'none';
        successEl.querySelector('p').textContent = "We've sent your reservation request to us on WhatsApp — please tap send there to confirm.";
        successEl.style.display = 'block';
      });
    });
  }

  /* ---------------- Checkout (Order Now page) ---------------- */
  function initCheckout(){
    var form = document.getElementById('checkoutForm');
    if(!form) return;

    var listEl = document.getElementById('checkoutList');
    var totalEl = document.getElementById('checkoutTotal');
    var errorEl = document.getElementById('checkoutError');
    var successEl = document.getElementById('orderSuccess');
    var addressField = document.getElementById('addressField');
    var submitBtn = document.getElementById('checkoutSubmitBtn');
    var deliveryType = 'pickup';

    function renderSummary(){
      var cart = getCart();
      if(cart.length === 0){
        listEl.innerHTML = '<div class="cart-empty">Your cart is empty. <a href="menu.html" style="color:var(--green);">Browse the menu</a> to add items.</div>';
        submitBtn.disabled = true;
      } else {
        listEl.innerHTML = cart.map(function(row){
          return '<div class="checkout-summary-row"><span>' + row.quantity + '&times; ' + row.name + '</span><span class="mono">Rs ' + (row.price * row.quantity).toLocaleString() + '</span></div>';
        }).join('');
        submitBtn.disabled = false;
      }
      totalEl.textContent = 'Rs ' + cartTotal().toLocaleString();
    }
    renderSummary();

    document.querySelectorAll('[data-delivery]').forEach(function(btn){
      btn.addEventListener('click', function(){
        document.querySelectorAll('[data-delivery]').forEach(function(b){ b.classList.remove('active'); });
        btn.classList.add('active');
        deliveryType = btn.getAttribute('data-delivery');
        addressField.classList.toggle('show', deliveryType === 'delivery');
        document.getElementById('co-address').required = deliveryType === 'delivery';
        submitBtn.textContent = deliveryType === 'delivery' ? 'Place Order — Cash on Delivery' : 'Place Order — Cash on Pickup';
      });
    });

    var paymentNote = document.getElementById('paymentNote');
    document.querySelectorAll('[data-payment]').forEach(function(btn){
      btn.addEventListener('click', function(){
        if(btn.getAttribute('data-payment') === 'online'){
          // Not live yet — show the note but keep Cash selected so checkout still works.
          paymentNote.classList.add('show');
          return;
        }
        document.querySelectorAll('[data-payment]').forEach(function(b){ b.classList.remove('active'); });
        btn.classList.add('active');
        paymentNote.classList.remove('show');
      });
    });

    form.addEventListener('submit', function(e){
      e.preventDefault();
      errorEl.style.display = 'none';
      var cart = getCart();
      if(cart.length === 0){ errorEl.textContent = 'Your cart is empty.'; errorEl.style.display = 'block'; return; }

      var name = document.getElementById('co-name').value.trim();
      var phone = document.getElementById('co-phone').value.trim();
      var address = document.getElementById('co-address').value.trim();
      var notes = document.getElementById('co-notes').value.trim();

      if(!name || !phone){ errorEl.textContent = 'Please fill in your name and phone.'; errorEl.style.display = 'block'; return; }
      if(deliveryType === 'delivery' && !address){ errorEl.textContent = 'Please add a delivery address.'; errorEl.style.display = 'block'; return; }

      var payload = {
        customerName: name,
        phone: phone,
        deliveryType: deliveryType,
        address: address || null,
        notes: notes || null,
        paymentMethod: 'cash',
        items: cart.map(function(row){ return { id: row.dbId, name: row.name, price: row.price, quantity: row.quantity }; })
      };

      submitBtn.disabled = true;
      submitBtn.textContent = 'Placing order...';

      fetch(BACKEND_URL + '/api/orders', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload)
      })
      .then(function(res){
        if(!res.ok) throw new Error('order failed');
        return res.json();
      })
      .then(function(){
        clearCart();
        form.style.display = 'none';
        successEl.style.display = 'block';
      })
      .catch(function(){
        // Backend unreachable — fall back to WhatsApp so the order is never lost
        var lines = cart.map(function(row){ return row.quantity + 'x ' + row.name + ' (Rs ' + (row.price * row.quantity) + ')'; }).join('\n');
        var text = 'New order from the website:\n\nName: ' + name + '\nPhone: ' + phone +
          '\nType: ' + deliveryType + (address ? ('\nAddress: ' + address) : '') +
          (notes ? ('\nNotes: ' + notes) : '') + '\n\n' + lines + '\n\nTotal: Rs ' + cartTotal();
        window.open('https://wa.me/' + BUSINESS.whatsapp + '?text=' + encodeURIComponent(text), '_blank');
        clearCart();
        form.style.display = 'none';
        successEl.querySelector('p').textContent = "We've sent your order to us on WhatsApp — please tap send there to confirm.";
        successEl.style.display = 'block';
      });
    });
  }

  /* ---------------- "Chat with us" trigger buttons ---------------- */
  function initChatTriggers(){
    document.querySelectorAll('[data-open-chat]').forEach(function(btn){
      btn.addEventListener('click', function(){
        var bubble = document.querySelector('.chat-bubble');
        var panel = document.querySelector('.chat-panel');
        if(panel && !panel.classList.contains('open')) panel.classList.add('open');
        if(bubble) bubble.scrollIntoView({behavior:'smooth', block:'end'});
      });
    });
  }

  /* ---------------- PWA service worker (installable "app") ---------------- */
  function initPWA(){
    if('serviceWorker' in navigator){
      window.addEventListener('load', function(){
        navigator.serviceWorker.register('sw.js').catch(function(){});
      });
    }
  }

  /* ---------------- Static 3D video cards (Specials page) ---------------- */
  function initStaticVideoCards(){
    document.querySelectorAll('[data-video-trigger]').forEach(function(el){
      el.style.cursor = 'pointer';
      el.addEventListener('click', function(){
        openLightbox(el.getAttribute('data-video-trigger'), true);
      });
    });
  }

  /* ---------------- Init ---------------- */
  document.addEventListener('DOMContentLoaded', function(){
    initPWA();
    initLightbox();
    hydrateStatic();
    initNav();
    initFloatingCall();
    initCart();
    initChatbot();
    initContactForm();
    initCheckout();
    initReservation();
    initChatTriggers();
    initStaticVideoCards();

    loadMenuData().then(function(){
      renderMenuGrid('menuGrid', {withFilter:true});
      renderTextMenu('textMenuList');
      renderMenuGrid('homeFeaturedGrid', {onlySpecial:true});
      renderGallery('galleryGrid');
      initMenuSearch();
      renderSpecials('specialsGrid');
      renderSpecials('homeSpecialsGrid', 6);
      observeAll('.reveal');
    });

    renderFlavours('regularFlavours', (typeof regularFlavours !== 'undefined') ? regularFlavours : [], false);
    renderFlavours('specialFlavours', (typeof specialFlavours !== 'undefined') ? specialFlavours : [], true);
    renderDeals('dealsGrid');
    renderFAQ('faqList');

    observeAll('.reveal');
  });

})();
