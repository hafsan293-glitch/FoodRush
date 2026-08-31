// FoodRush — minimal service worker (enables "Add to Home Screen")
const CACHE_NAME = 'foodrush-v1';
const CORE_ASSETS = [
  'index.html','about.html','menu.html','specials.html','order.html','faq.html','contact.html','gallery.html',
  'style.css','app.js','data.js','icon-192.png','icon-512.png'
];

self.addEventListener('install', function(event){
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache){ return cache.addAll(CORE_ASSETS); })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function(event){
  event.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.filter(function(k){ return k !== CACHE_NAME; }).map(function(k){ return caches.delete(k); }));
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', function(event){
  if(event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then(function(cached){
      return cached || fetch(event.request).catch(function(){ return caches.match('index.html'); });
    })
  );
});
