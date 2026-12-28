(() => {
  const API_BASE = (document.querySelector('meta[name="esim-api-base"]')?.content || window.FREELINE_ESIM_API_BASE || '').replace(/\/$/, '');
  const fallback = [
    {id:'demo-jp-1gb',name:'Japan · 1 GB',country_name:'Japan',country_code:'JP',data_mb:1024,validity_days:7,retail_price:null,currency:'USD',demo:true},
    {id:'demo-jp-3gb',name:'Japan · 3 GB',country_name:'Japan',country_code:'JP',data_mb:3072,validity_days:15,retail_price:null,currency:'USD',demo:true},
    {id:'demo-se-3gb',name:'Sverige · 3 GB',country_name:'Sweden',country_code:'SE',data_mb:3072,validity_days:15,retail_price:null,currency:'USD',demo:true},
    {id:'demo-us-5gb',name:'USA · 5 GB',country_name:'United States',country_code:'US',data_mb:5120,validity_days:30,retail_price:null,currency:'USD',demo:true},
    {id:'demo-eu-5gb',name:'Europa · 5 GB',country_name:'Europe',country_code:null,data_mb:5120,validity_days:30,retail_price:null,currency:'USD',demo:true},
    {id:'demo-th-10gb',name:'Thailand · 10 GB',country_name:'Thailand',country_code:'TH',data_mb:10240,validity_days:30,retail_price:null,currency:'USD',demo:true}
  ];
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let products = [];
  let mode = 'demo';
  let selectedProduct = null;

  $('#year').textContent = new Date().getFullYear();

  function formatData(p) {
    if (p.unlimited || p.data_mb == null) return 'Obegränsad data';
    const gb = p.data_mb / 1024;
    return (Number.isInteger(gb) ? gb : gb.toFixed(1)) + ' GB';
  }
  function flag(code) {
    if (!code || code.length !== 2) return '🌍';
    return [...code.toUpperCase()].map(c => String.fromCodePoint(127397 + c.charCodeAt(0))).join('');
  }
  function render() {
    const q = $('#search').value.trim().toLowerCase();
    const country = $('#country-filter').value;
    const visible = products.filter(p => {
      const hay = [p.name,p.country_name,p.country_code].join(' ').toLowerCase();
      return (!q || hay.includes(q)) && (!country || p.country_code === country || p.country_name === country);
    });
    $('#catalog-count').textContent = visible.length + (visible.length === 1 ? ' datapaket' : ' datapaket');
    $('#plans').innerHTML = visible.map(p => {
      const price = mode === 'provider' && Number.isFinite(Number(p.retail_price))
        ? '<span class="demo-price">Rek. pris</span><strong>' + esc(Number(p.retail_price).toFixed(2)) + ' ' + esc(p.currency || 'USD') + '</strong>'
        : '<span class="demo-price">Pris visas när katalogen ansluts</span><strong>—</strong>';
      return '<article class="plan-card"><div class="plan-top"><span class="flag">' + flag(p.country_code) + '</span><span class="region">' + esc(p.country_name || 'Region') + '</span></div><h3>' + esc(p.name) + '</h3><p class="plan-meta">' + esc(formatData(p)) + ' · ' + esc(p.validity_days ?? '—') + ' dagar</p><div class="plan-bottom"><div>' + price + '</div><button class="details-button" type="button" data-id="' + esc(p.id) + '">Visa paket</button></div></article>';
    }).join('');
    $('#empty').hidden = visible.length > 0;
  }
  function populateCountries() {
    const countries = [...new Map(products.filter(p => p.country_name).map(p => [p.country_code || p.country_name,{code:p.country_code || p.country_name,name:p.country_name}])).values()].sort((a,b)=>a.name.localeCompare(b.name));
    $('#country-filter').innerHTML = '<option value="">Alla destinationer</option>' + countries.map(c => '<option value="' + esc(c.code) + '">' + esc(c.name) + '</option>').join('');
  }
  async function load() {
    try {
      const response = await fetch(API_BASE + '/api/catalog', {headers:{Accept:'application/json'}});
      if (!response.ok) throw new Error('API unavailable');
      const payload = await response.json();
      if (!Array.isArray(payload.data) || !payload.data.length) throw new Error('Catalog empty');
      products = payload.data;
      mode = payload.mode === 'simtasy-test' ? 'provider' : 'demo';
      if (mode === 'provider') {
        $('#mode-banner').innerHTML = '<strong>Testkatalog ansluten</strong><span>Leverantörens katalog visas i testläge. Inga köp, betalningar eller riktiga eSIM genomförs.</span>';
      }
    } catch {
      products = fallback;
      mode = 'demo';
    }
    populateCountries();
    render();
  }
  $('#search').addEventListener('input',render);
  $('#country-filter').addEventListener('change',render);
  $('#plans').addEventListener('click',e => {
    const button = e.target.closest('[data-id]');
    if (!button) return;
    const p = products.find(x => x.id === button.dataset.id);
    if (!p) return;
    selectedProduct = p;
    $('#dialog-title').textContent = p.name;
    $('#dialog-description').textContent = formatData(p) + ' · ' + (p.validity_days ?? '—') + ' dagars giltighet. ' + (p.country_name || 'Regional täckning') + '.';
    $('#order-result').textContent = '';
    $('#demo-order').disabled = false;
    $('#demo-order').textContent = mode === 'provider' ? 'Skapa testorder (utan kostnad)' : 'Simulera testflöde';
    $('#plan-dialog').showModal();
  });
  $('#demo-order').addEventListener('click', async () => {
    if (!selectedProduct) return;
    const button = $('#demo-order');
    const result = $('#order-result');
    button.disabled = true;
    button.textContent = 'Testar …';
    result.textContent = '';
    try {
      if (API_BASE) {
        const response = await fetch(API_BASE + '/api/orders', {
          method: 'POST',
          headers: {'Content-Type':'application/json','Idempotency-Key':'freeline-demo-' + crypto.randomUUID()},
          body: JSON.stringify({product_id:selectedProduct.id})
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Testanropet misslyckades');
        result.textContent = payload.mode === 'simtasy-test'
          ? 'Godkänt: leverantörens sandbox returnerade en simulerad order. Ingen wallet-debitering eller nätverksaktivering skedde.'
          : 'Demo klar: en syntetisk testrespons skapades. Ingen order skickades till en leverantör.';
      } else {
        result.textContent = 'Lokal förhandsvisning klar. Ingen serverkontakt, beställning, betalning eller eSIM-aktivering utfördes.';
      }
    } catch (error) {
      result.textContent = 'Testet kunde inte slutföras: ' + error.message;
    } finally {
      button.disabled = false;
      button.textContent = mode === 'provider' ? 'Skapa testorder (utan kostnad)' : 'Simulera testflöde';
    }
  });
  load();
})();