// admin.js — FoodRush admin dashboard logic (vanilla JS, no framework)
(function(){

  var CAT_LABELS = {rolls:'Rolls & wraps', burgers:'Burgers', pizza:'Pizza specials', sides:'Sides & others'};

  // ---- Auth guard ----
  fetch('/api/auth/me').then(function(r){
    if(!r.ok) window.location.href = '/admin/login.html';
  });

  document.getElementById('logoutBtn').addEventListener('click', function(){
    fetch('/api/auth/logout', {method:'POST'}).then(function(){
      window.location.href = '/admin/login.html';
    });
  });

  // ---- Toast ----
  var toast = document.getElementById('toast');
  var toastTimer;
  function showToast(msg, isError){
    toast.textContent = msg;
    toast.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ toast.classList.remove('show'); }, 2800);
  }

  // ---- Tabs ----
  var tabs = document.querySelectorAll('.tab');
  tabs.forEach(function(tab){
    tab.addEventListener('click', function(){
      tabs.forEach(function(t){ t.classList.remove('active'); });
      tab.classList.add('active');
      var target = tab.getAttribute('data-tab');
      document.getElementById('tab-menu').style.display = target === 'menu' ? '' : 'none';
      document.getElementById('tab-orders').style.display = target === 'orders' ? '' : 'none';
      document.getElementById('tab-reservations').style.display = target === 'reservations' ? '' : 'none';
      document.getElementById('tab-messages').style.display = target === 'messages' ? '' : 'none';
      if(target === 'messages') loadMessages();
      if(target === 'orders') loadOrders();
      if(target === 'reservations') loadReservations();
    });
  });

  // ---- Menu table ----
  var menuTableBody = document.getElementById('menuTableBody');
  var menuEmpty = document.getElementById('menuEmpty');
  var currentItems = [];

  function badgeHtml(item){
    var html = '';
    if(item.isNew) html += '<span class="badge badge-new">New</span>';
    if(item.isSpecial) html += '<span class="badge badge-special">Popular</span>';
    if(item.isSoldOut) html += '<span class="badge badge-soldout">Sold Out</span>';
    return html;
  }

  function loadMenu(){
    fetch('/api/admin/menu').then(function(r){ return r.json(); }).then(function(items){
      currentItems = items;
      menuTableBody.innerHTML = '';
      menuEmpty.style.display = items.length ? 'none' : 'block';
      items.forEach(function(item){
        var tr = document.createElement('tr');
        tr.innerHTML =
          '<td class="thumb-cell">' + (item.imagePath ? '<img src="' + item.imagePath + '">' : '<div class="no-img">No photo</div>') + '</td>' +
          '<td>' + item.name + '</td>' +
          '<td>' + (CAT_LABELS[item.category] || item.category) + '</td>' +
          '<td>' + (item.price ? 'Rs ' + item.price : 'Ask price') + '</td>' +
          '<td>' + badgeHtml(item) + '</td>' +
          '<td class="row-actions"><button data-edit="' + item.id + '">Edit</button></td>';
        tr.querySelector('[data-edit]').addEventListener('click', function(){ openModal(item); });
        menuTableBody.appendChild(tr);
      });
    }).catch(function(){ showToast('Could not load menu items', true); });
  }

  // ---- Orders table ----
  var STATUS_OPTIONS = ['pending', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled'];
  var STATUS_LABELS = {pending:'Pending', confirmed:'Confirmed', preparing:'Preparing', ready:'Ready', completed:'Completed', cancelled:'Cancelled'};

  function loadOrders(){
    fetch('/api/admin/orders').then(function(r){ return r.json(); }).then(function(orders){
      var body = document.getElementById('ordersTableBody');
      var empty = document.getElementById('ordersEmpty');
      body.innerHTML = '';
      empty.style.display = orders.length ? 'none' : 'block';

      var pendingCount = orders.filter(function(o){ return o.status === 'pending'; }).length;
      var badge = document.getElementById('ordersBadge');
      if(pendingCount > 0){ badge.textContent = pendingCount; badge.style.display = ''; }
      else { badge.style.display = 'none'; }

      orders.forEach(function(order){
        var tr = document.createElement('tr');
        var itemsText = order.items.map(function(i){ return i.quantity + '&times; ' + i.name; }).join(', ');
        var options = STATUS_OPTIONS.map(function(s){
          return '<option value="' + s + '"' + (s === order.status ? ' selected' : '') + '>' + STATUS_LABELS[s] + '</option>';
        }).join('');
        tr.innerHTML =
          '<td>#' + order.id + '</td>' +
          '<td>' + order.customerName + '<br><span style="color:var(--muted); font-size:11.5px;">' + order.phone + '</span></td>' +
          '<td><span class="order-type-pill">' + order.deliveryType + '</span>' + (order.address ? '<div style="font-size:11px; color:var(--muted); margin-top:4px; max-width:140px;">' + order.address + '</div>' : '') + '</td>' +
          '<td class="order-items-cell">' + itemsText + (order.notes ? ('<div style="margin-top:4px; font-style:italic;">"' + order.notes + '"</div>') : '') + '</td>' +
          '<td>Rs ' + order.total + '</td>' +
          '<td><span class="order-type-pill">' + (order.paymentMethod === 'online' ? 'Online' : 'Cash') + '</span></td>' +
          '<td><select class="status-select status-' + order.status + '" data-order-id="' + order.id + '">' + options + '</select></td>' +
          '<td style="font-size:11.5px; color:var(--muted);">' + order.createdAt + '</td>';
        var select = tr.querySelector('select');
        select.addEventListener('change', function(){
          var newStatus = select.value;
          fetch('/api/admin/orders/' + order.id, {
            method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify({status: newStatus})
          }).then(function(r){ if(!r.ok) throw new Error('fail'); return r.json(); })
            .then(function(){
              select.className = 'status-select status-' + newStatus;
              showToast('Order #' + order.id + ' marked ' + STATUS_LABELS[newStatus]);
              loadOrders();
            })
            .catch(function(){ showToast('Could not update order status', true); });
        });
        body.appendChild(tr);
      });
    }).catch(function(){ showToast('Could not load orders', true); });
  }

  // ---- Reservations table ----
  var RES_STATUS_OPTIONS = ['pending', 'confirmed', 'cancelled'];
  var RES_STATUS_LABELS = {pending:'Pending', confirmed:'Confirmed', cancelled:'Cancelled'};

  function loadReservations(){
    fetch('/api/admin/reservations').then(function(r){ return r.json(); }).then(function(reservations){
      var body = document.getElementById('reservationsTableBody');
      var empty = document.getElementById('reservationsEmpty');
      body.innerHTML = '';
      empty.style.display = reservations.length ? 'none' : 'block';

      var pendingCount = reservations.filter(function(r){ return r.status === 'pending'; }).length;
      var badge = document.getElementById('reservationsBadge');
      if(pendingCount > 0){ badge.textContent = pendingCount; badge.style.display = ''; }
      else { badge.style.display = 'none'; }

      reservations.forEach(function(resv){
        var tr = document.createElement('tr');
        var options = RES_STATUS_OPTIONS.map(function(s){
          return '<option value="' + s + '"' + (s === resv.status ? ' selected' : '') + '>' + RES_STATUS_LABELS[s] + '</option>';
        }).join('');
        tr.innerHTML =
          '<td>' + resv.customerName + '<br><span style="color:var(--muted); font-size:11.5px;">' + resv.phone + '</span></td>' +
          '<td>' + resv.partySize + '</td>' +
          '<td>' + resv.date + '</td>' +
          '<td>' + resv.time + '</td>' +
          '<td class="order-items-cell">' + (resv.notes || '—') + '</td>' +
          '<td><select class="status-select status-' + resv.status + '" data-res-id="' + resv.id + '">' + options + '</select></td>' +
          '<td style="font-size:11.5px; color:var(--muted);">' + resv.createdAt + '</td>';
        var select = tr.querySelector('select');
        select.addEventListener('change', function(){
          var newStatus = select.value;
          fetch('/api/admin/reservations/' + resv.id, {
            method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify({status: newStatus})
          }).then(function(r){ if(!r.ok) throw new Error('fail'); return r.json(); })
            .then(function(){
              select.className = 'status-select status-' + newStatus;
              showToast('Reservation marked ' + RES_STATUS_LABELS[newStatus]);
              loadReservations();
            })
            .catch(function(){ showToast('Could not update reservation', true); });
        });
        body.appendChild(tr);
      });
    }).catch(function(){ showToast('Could not load reservations', true); });
  }

  // ---- Messages table ----
  var messagesLoaded = false;
  function loadMessages(){
    fetch('/api/admin/messages').then(function(r){ return r.json(); }).then(function(rows){
      var body = document.getElementById('messagesTableBody');
      var empty = document.getElementById('messagesEmpty');
      body.innerHTML = '';
      empty.style.display = rows.length ? 'none' : 'block';
      rows.forEach(function(row){
        var tr = document.createElement('tr');
        tr.innerHTML =
          '<td>' + (row.name || '—') + '</td>' +
          '<td>' + (row.phone || '—') + '</td>' +
          '<td>' + (row.message || '—') + '</td>' +
          '<td>' + (row.created_at || '') + '</td>';
        body.appendChild(tr);
      });
    }).catch(function(){ showToast('Could not load messages', true); });
  }

  // ---- Modal (add/edit) ----
  var modal = document.getElementById('itemModal');
  var form = document.getElementById('itemForm');
  var imgPreview = document.getElementById('imgPreview');
  var pendingImageData = null;

  function openModal(item){
    form.reset();
    imgPreview.className = 'img-preview';
    pendingImageData = null;
    document.getElementById('deleteItemBtn').style.display = item ? '' : 'none';

    if(item){
      document.getElementById('modalTitle').textContent = 'Edit Menu Item';
      document.getElementById('itemId').value = item.id;
      document.getElementById('itemName').value = item.name;
      document.getElementById('itemPrice').value = item.price || 0;
      document.getElementById('itemCategory').value = item.category;
      document.getElementById('itemTag').value = item.tag || '';
      document.getElementById('itemDesc').value = item.description || '';
      document.getElementById('itemNew').checked = item.isNew;
      document.getElementById('itemSpecial').checked = item.isSpecial;
      document.getElementById('itemSoldOut').checked = item.isSoldOut;
      if(item.imagePath){
        imgPreview.src = item.imagePath;
        imgPreview.className = 'img-preview show';
      }
    } else {
      document.getElementById('modalTitle').textContent = 'Add Menu Item';
      document.getElementById('itemId').value = '';
    }
    modal.classList.add('open');
  }

  function closeModal(){ modal.classList.remove('open'); }

  document.getElementById('addItemBtn').addEventListener('click', function(){ openModal(null); });
  document.getElementById('cancelModalBtn').addEventListener('click', closeModal);
  modal.addEventListener('click', function(e){ if(e.target === modal) closeModal(); });

  document.getElementById('itemImage').addEventListener('change', function(e){
    var file = e.target.files[0];
    if(!file) return;
    var reader = new FileReader();
    reader.onload = function(){
      pendingImageData = reader.result;
      imgPreview.src = reader.result;
      imgPreview.className = 'img-preview show';
    };
    reader.readAsDataURL(file);
  });

  form.addEventListener('submit', function(e){
    e.preventDefault();
    var id = document.getElementById('itemId').value;
    var payload = {
      name: document.getElementById('itemName').value.trim(),
      price: Number(document.getElementById('itemPrice').value) || 0,
      category: document.getElementById('itemCategory').value,
      tag: document.getElementById('itemTag').value || null,
      description: document.getElementById('itemDesc').value.trim() || null,
      isNew: document.getElementById('itemNew').checked,
      isSpecial: document.getElementById('itemSpecial').checked,
      isSoldOut: document.getElementById('itemSoldOut').checked
    };
    if(pendingImageData) payload.imageData = pendingImageData;

    var url = id ? '/api/admin/menu/' + id : '/api/admin/menu';
    var method = id ? 'PUT' : 'POST';

    fetch(url, {method: method, headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload)})
      .then(function(r){ if(!r.ok) throw new Error('Save failed'); return r.json(); })
      .then(function(){
        closeModal();
        showToast(id ? 'Item updated' : 'Item added');
        loadMenu();
      })
      .catch(function(){ showToast('Could not save item', true); });
  });

  document.getElementById('deleteItemBtn').addEventListener('click', function(){
    var id = document.getElementById('itemId').value;
    if(!id) return;
    if(!confirm('Delete this item? This cannot be undone.')) return;
    fetch('/api/admin/menu/' + id, {method:'DELETE'})
      .then(function(r){ if(!r.ok) throw new Error('Delete failed'); })
      .then(function(){
        closeModal();
        showToast('Item deleted');
        loadMenu();
      })
      .catch(function(){ showToast('Could not delete item', true); });
  });

  loadMenu();
  loadOrders();
  loadReservations();
})();
