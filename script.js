const SUPABASE_URL = "https://tuyybzyeuwterpdxlieq.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_lkpdaeB0f_ndbhb_xye6Eg_EZBnQj6K";
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const PRODUCT_SIZES = ["P", "M", "G", "GG"];
const PRODUCT_IMAGE_PLACEHOLDER = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800"><rect width="600" height="800" fill="#FFECEF"/><text x="50%" y="50%" fill="#A12056" font-family="sans-serif" font-size="48" text-anchor="middle">LD Fitness</text></svg>');
let homeLookConfig = { slug: "", name: "", image: "" };
let homeLookUploadedImage = "";
const ADMIN_EMAILS = [
  "mathuesdiorgines26@gmail.com",
  "sofiamatheusdiogenes@gmail.com",
];

// Navegacao entre as telas da loja
const pages = {
  home: document.getElementById("page-home"),
  product: document.getElementById("page-product"),
  cart: document.getElementById("page-cart"),
  auth: document.getElementById("page-auth"),
  admin: document.getElementById("page-admin")
};
let authReturnRoute = "home";
let authReturnSlug = "";

let adminAccessVerified = false;
let adminAccessPromise = null;

async function verifyAdminAccess() {
  if (adminAccessVerified) return true;
  if (adminAccessPromise) return adminAccessPromise;

  adminAccessPromise = (async () => {
    const { data: userData, error: userError } =
      await supabaseClient.auth.getUser();

    if (userError || !userData?.user) {
      return false;
    }

    const { data, error } = await supabaseClient
      .from("app_admins")
      .select("user_id")
      .eq("user_id", userData.user.id)
      .maybeSingle();

    if (error) {
      console.error("Erro ao verificar administrador:", error.message);
      return false;
    }

    adminAccessVerified = Boolean(data);
    return adminAccessVerified;
  })();

  try {
    return await adminAccessPromise;
  } finally {
    adminAccessPromise = null;
  }
}

async function navigate(route, options = {}) {
  if (route === "product" && !PRODUCTS[options.slug]) {
    route = "home";
  }

  if (route === "admin" && !(await verifyAdminAccess())) {
    route = "auth";
    history.replaceState(null, "", "#auth");
  }

  if (route === "auth") {
    const currentHash = location.hash;
    if (currentHash.startsWith("#produto/")) {
      authReturnRoute = "product";
      authReturnSlug = decodeURIComponent(currentHash.split("/")[1]);
    } else if (pages.home && !pages.home.hidden) {
      authReturnRoute = "home";
    } else if (pages.cart && !pages.cart.hidden) {
      authReturnRoute = "cart";
    } else if (pages.product && !pages.product.hidden) {
      authReturnRoute = "product";
      authReturnSlug = "";
    }
    pages.auth.hidden = false;
    document.body.classList.add("modal-open");
    setAuthMode("login");
  } else {
    Object.entries(pages).forEach(([name, page]) => {
      page.hidden = name !== route;
    });
    pages.auth.hidden = true;
    document.body.classList.remove("modal-open");
  }

  if (route === "product") {
    renderProduct(options.slug);
  }

  if (route === "cart") {
    renderCart();
  }

  if (route === "admin") {
    renderAdmin();
  }

  const hash = route === "product"
    ? "#produto/" + encodeURIComponent(options.slug)
    : "#" + route;

  if (location.hash !== hash) {
    history.pushState(null, "", hash);
  }

  window.scrollTo({ top: 0, behavior: "instant" });
}

async function routeFromHash() {
  const hash = decodeURIComponent(location.hash.replace(/^#/, ""));

  if (hash.startsWith("produto/")) {
    navigate("product", { slug: hash.split("/")[1] });
  } else if (hash === "admin") {
    if (await verifyAdminAccess()) {
      navigate("admin");
    } else {
      navigate("auth");
      history.replaceState(null, "", "#auth");
    }
  } else if (pages[hash]) {
    navigate(hash);
  } else {
    navigate("home");
  }
}

document.querySelectorAll("[data-route]").forEach((button) => {
  button.addEventListener("click", () => navigate(button.dataset.route));
});

document.querySelectorAll("[data-scroll]").forEach((button) => {
  button.addEventListener("click", () => {
    navigate("home");
    requestAnimationFrame(() => {
      const target = document.getElementById(button.dataset.scroll);
      target?.scrollIntoView({ behavior: "smooth" });
    });
  });
});

window.addEventListener("popstate", routeFromHash);

// Produtos carregados do cadastro administrativo.
const PRODUCTS = {};
const productImageRequests = new Map();
let productImageFlushScheduled = false;
const productImageObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        productImageObserver.unobserve(entry.target);
        requestProductImage(entry.target.dataset.productImageSlug);
      });
    }, { rootMargin: "300px 0px" })
  : null;

function requestProductImage(slug) {
  const product = PRODUCTS[slug];
  if (!product) return Promise.resolve(PRODUCT_IMAGE_PLACEHOLDER);
  if (product.img) return Promise.resolve(product.img);
  if (productImageRequests.has(slug)) return productImageRequests.get(slug).promise;

  let resolveRequest;
  const promise = new Promise((resolve) => { resolveRequest = resolve; });
  productImageRequests.set(slug, { promise, resolve: resolveRequest });
  if (!productImageFlushScheduled) {
    productImageFlushScheduled = true;
    queueMicrotask(flushProductImageRequests);
  }
  return promise;
}

async function flushProductImageRequests() {
  const slugs = [...productImageRequests.keys()];
  productImageFlushScheduled = false;
  if (!slugs.length) return;

  let data = [];
  let error = null;
  try {
    ({ data, error } = await supabaseClient
      .from("products")
      .select("slug,image_url")
      .in("slug", slugs));
  } catch (requestError) {
    error = requestError;
  }
  const images = new Map((data || []).map((row) => [row.slug, row.image_url || ""]));

  slugs.forEach((slug) => {
    const request = productImageRequests.get(slug);
    const product = PRODUCTS[slug];
    if (!request) return;
    const image = !error && images.get(slug) ? images.get(slug) : PRODUCT_IMAGE_PLACEHOLDER;
    if (product) product.img = image;
    document.querySelectorAll("[data-product-image-slug]").forEach((element) => {
      if (element.dataset.productImageSlug !== slug) return;
      element.src = image;
      element.alt = product?.name || "Imagem do produto";
    });
    document.querySelectorAll("[data-admin-slug]").forEach((card) => {
      if (card.dataset.adminSlug !== slug) return;
      const imageInput = card.querySelector("[data-edit-photo]");
      if (imageInput && !imageInput.value) imageInput.value = image;
    });
    if (homeLookConfig.slug === slug) {
      const homeImage = document.getElementById("home-look-image");
      if (homeImage) homeImage.src = image;
    }
    request.resolve(image);
    productImageRequests.delete(slug);
  });
}

function prepareProductImage(image, product) {
  image.dataset.productImageSlug = product.slug;
  image.loading = "lazy";
  image.decoding = "async";
  image.src = product.img || PRODUCT_IMAGE_PLACEHOLDER;
  image.alt = product.name;
  if (!product.img) {
    if (productImageObserver) productImageObserver.observe(image);
    else requestProductImage(product.slug);
  }
}

async function imageFileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error("Não foi possível ler a imagem."));
    reader.readAsDataURL(file);
  });
}

async function compressImageFile(file) {
  if (!window.createImageBitmap || !file.type.startsWith("image/")) {
    return imageFileToDataURL(file);
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const compressed = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.8));
    if (!compressed || compressed.size >= file.size) return imageFileToDataURL(file);
    return imageFileToDataURL(compressed);
  } catch {
    return imageFileToDataURL(file);
  }
}
const LEGACY_SAMPLE_PRODUCT_SLUGS = new Set([
  "conjunto-aurora",
  "macaquinho-perola",
  "conjunto-champagne",
  "legging-essencial",
  "top-halter",
  "conjunto-velvet"
]);

// Configuracoes administrativas persistidas no navegador
const ADMIN_STORAGE_KEY = "ld_admin_catalog";

function getDefaultInventory() {
  return Object.fromEntries(
    Object.keys(PRODUCTS).map((slug) => [slug, { stock: 12, removed: false }])
  );
}

function loadAdminCatalog() {
  try {
    const stored = JSON.parse(localStorage.getItem(ADMIN_STORAGE_KEY));
    const custom = (stored?.custom || []).map((product) => ({
      ...product,
      img: product.img?.startsWith("data:") ? "" : (product.img || "")
    }));
    if (custom.some((product, index) => product.img !== stored?.custom?.[index]?.img)) {
      localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify({ ...stored, custom }));
    }
    return {
      inventory: { ...getDefaultInventory(), ...(stored?.inventory || {}) },
      overrides: stored?.overrides || {},
      custom,
      deleted: stored?.deleted || []
    };
  } catch {
    return { inventory: getDefaultInventory(), overrides: {}, custom: [], deleted: [] };
  }
}

let adminCatalog = loadAdminCatalog();

function syncCustomProducts() {
  adminCatalog.custom.forEach((product) => {
    PRODUCTS[product.slug] = product;
  });
}

syncCustomProducts();

adminCatalog.deleted.forEach((slug) => {
  delete PRODUCTS[slug];
});

Object.entries(adminCatalog.overrides).forEach(([slug, changes]) => {
  if (PRODUCTS[slug]) Object.assign(PRODUCTS[slug], changes);
});

function saveAdminCatalog() {
  const compactCatalog = {
    ...adminCatalog,
    custom: adminCatalog.custom.map((product) => ({
      ...product,
      img: product.img?.startsWith("data:") ? "" : (product.img || "")
    }))
  };
  localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(compactCatalog));
  syncCustomProducts();
  Object.entries(adminCatalog.overrides).forEach(([slug, changes]) => {
    if (PRODUCTS[slug]) Object.assign(PRODUCTS[slug], changes);
  });
  applyCatalogToVitrine();
  renderAdmin();
  applyHomeLookConfig();
}

async function loadSupabaseProducts() {
  const { data, error } = await supabaseClient
    .from("products")
    .select("slug,name,category,audience,subtitle,price,badge,description,discount_enabled,discount_percent,size_stock,stock,active,created_at")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Erro ao carregar produtos:", error.message);
    return;
  }

  const cachedImages = new Map(Object.entries(PRODUCTS).map(([slug, product]) => [slug, product.img || ""]));
  adminCatalog = { inventory: {}, overrides: {}, custom: [], deleted: [] };

  // O painel administrativo deve representar exatamente o banco:
  // nenhum produto removido permanece em PRODUCTS ou em adminCatalog.
  for (const slug of Object.keys(PRODUCTS)) {
    delete PRODUCTS[slug];
  }

  (data || []).forEach((row) => {
    if (!row.active || LEGACY_SAMPLE_PRODUCT_SLUGS.has(row.slug)) return;
    const product = {
      slug: row.slug,
      name: row.name,
      category: row.category,
      audience: row.audience || "Feminino",
      subtitle: row.subtitle || row.category,
      price: Number(row.price),
      badge: row.badge || "Novo",
      img: cachedImages.get(row.slug) || "",
      desc: row.description || "",
      discountEnabled: row.discount_enabled === true,
      discountPercent: Number(row.discount_percent || 0),
      sizeStock: normalizeSizeStock(row.size_stock, Number(row.stock || 0))
    };

    adminCatalog.custom.push(product);
    PRODUCTS[row.slug] = product;
    const sizeStock = normalizeSizeStock(row.size_stock, Number(row.stock || 0));
    adminCatalog.inventory[row.slug] = {
      stock: PRODUCT_SIZES.reduce((sum, size) => sum + sizeStock[size], 0),
      sizeStock,
      removed: false
    };
  });

  applyCatalogToVitrine();
  renderAdmin();
  applyHomeLookConfig();
}

async function saveSupabaseProduct(product, active = true) {
  const payload = {
    slug: product.slug,
    name: product.name,
    category: product.category,
    audience: product.audience || "Feminino",
    subtitle: product.subtitle || "",
    description: product.desc || "",
    price: product.price,
    stock: Number(product.stock || 0),
    discount_enabled: product.discountEnabled === true,
    discount_percent: getDiscountPercent(product),
    size_stock: product.sizeStock || {
      P: 0,
      M: 0,
      G: 0,
      GG: 0
    },
    image_url: product.img,
    active
  };

  const { error } = await supabaseClient
    .from("products")
    .upsert(payload, { onConflict: "slug" });

  if (error) throw error;
}

async function loadHomeLookConfig() {
  const fallback = localStorage.getItem("ld_home_look");
  if (fallback) {
    try {
      homeLookConfig = { ...homeLookConfig, ...JSON.parse(fallback) };
    } catch {}
  }

  const { data, error } = await supabaseClient
    .from("store_settings")
    .select("value")
    .eq("key", "home_look")
    .maybeSingle();

  if (!error && data?.value) {
    homeLookConfig = { ...homeLookConfig, ...data.value };
  }

  applyHomeLookConfig();
}

function applyHomeLookConfig() {
  const product = PRODUCTS[homeLookConfig.slug];
  const name = product ? (homeLookConfig.name || product.name) : "";
  const image = product ? (homeLookConfig.image || product.img || "") : "";

  const nameElement = document.getElementById("home-look-name");
  const imageElement = document.getElementById("home-look-image");
  const priceElement = document.getElementById("home-look-price");
  const card = document.getElementById("home-look-card");

  if (nameElement) nameElement.textContent = name;
  if (imageElement) {
    if (image) imageElement.src = image;
    else imageElement.src = PRODUCT_IMAGE_PLACEHOLDER;
    imageElement.alt = name;
    if (product && !image) {
      requestProductImage(product.slug).then((src) => {
        if (homeLookConfig.slug === product.slug) imageElement.src = src;
      });
    }
  }
  if (priceElement && product) {
    const percent = getDiscountPercent(product);
    priceElement.textContent = percent > 0
      ? "-" + percent + "% • " + formatBRL(getFinalPrice(product))
      : formatBRL(product.price);
  }
  if (card) {
    card.hidden = !product;
    card.onclick = () => navigate("product", { slug: homeLookConfig.slug });
    card.closest(".lg\\:col-span-6")?.toggleAttribute("hidden", !product);
  }

  const nameInput = document.getElementById("admin-home-look-name");
  const slugInput = document.getElementById("admin-home-look-slug");
  const imageInput = document.getElementById("admin-home-look-image");
  if (nameInput) nameInput.value = product ? (homeLookConfig.name || "") : "";
  if (slugInput) slugInput.value = product ? homeLookConfig.slug : "";
  if (imageInput) imageInput.value = product ? (homeLookConfig.image || "") : "";
}

async function saveHomeLookConfig() {
  const nameInput = document.getElementById("admin-home-look-name");
  const slugInput = document.getElementById("admin-home-look-slug");
  const imageInput = document.getElementById("admin-home-look-image");
  const config = {
    slug: slugInput.value,
    name: nameInput.value.trim(),
    image: homeLookUploadedImage || imageInput.value.trim()
  };

  if (!PRODUCTS[config.slug]) {
    throw new Error("Selecione um produto cadastrado.");
  }
  if (!config.name) return;
  homeLookConfig = config;
  localStorage.setItem("ld_home_look", JSON.stringify(config));

  const { error } = await supabaseClient
    .from("store_settings")
    .upsert({ key: "home_look", value: config }, { onConflict: "key" });

  if (error) throw error;
  homeLookUploadedImage = "";
  applyHomeLookConfig();
}

function getProductStock(slug) {
  return Number(adminCatalog.inventory[slug]?.stock ?? 0);
}

function normalizeSizeStock(sizeStock, fallbackStock = 0) {
  const normalized = {};
  let hasConfiguredStock = false;

  PRODUCT_SIZES.forEach((size) => {
    const value = Number(sizeStock?.[size]);
    if (Number.isFinite(value) && value >= 0) hasConfiguredStock = true;
    normalized[size] = Number.isFinite(value) && value >= 0 ? value : 0;
  });

  if (!hasConfiguredStock && fallbackStock > 0) normalized.P = fallbackStock;
  return normalized;
}

function getSizeStock(slug, size) {
  const inventory = adminCatalog.inventory[slug];
  if (inventory?.sizeStock?.[size] !== undefined) {
    return Number(inventory.sizeStock[size] || 0);
  }

  // Compatibilidade com o estoque antigo, usado antes de size_stock existir.
  if (size === "P") return Number(inventory?.stock ?? 0);
  return 0;
}

function formatBRL(value) {
  return "R$ " + value.toFixed(2).replace(".", ",");
}

function getDiscountPercent(product) {
  if (!product?.discountEnabled) return 0;
  return Math.min(90, Math.max(0, Number(product.discountPercent || 0)));
}

function getFinalPrice(product) {
  const percent = getDiscountPercent(product);
  return percent > 0 ? Number(product.price) * (1 - percent / 100) : Number(product.price);
}

function getPriceMarkup(product) {
  if (getDiscountPercent(product) <= 0) {
    return '<span class="font-mono text-mono-sm text-primary whitespace-nowrap">' + formatBRL(Number(product.price)) + '</span>';
  }

  return (
    '<div class="flex flex-col items-end">' +
    '<span class="px-2 py-0.5 rounded-full bg-error text-on-error font-label text-label-sm">-' + getDiscountPercent(product) + '%</span>' +
    '<span class="font-mono text-mono-sm text-on-surface-variant line-through">' + formatBRL(Number(product.price)) + '</span>' +
    '<span class="font-mono text-mono-sm text-primary whitespace-nowrap">' + formatBRL(getFinalPrice(product)) + '</span>' +
    '</div>'
  );
}

const DESCRIPTION_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "P", "DIV", "BR", "UL", "OL", "LI"]);

function sanitizeDescription(value) {
  const source = String(value || "");
  const parsed = new DOMParser().parseFromString(source, "text/html");
  const cleanChildren = (parent) => {
    [...parent.childNodes].forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) return;
      if (node.nodeType !== Node.ELEMENT_NODE) {
        node.remove();
        return;
      }
      cleanChildren(node);
      if (!DESCRIPTION_TAGS.has(node.tagName)) {
        node.replaceWith(...node.childNodes);
        return;
      }
      [...node.attributes].forEach((attribute) => node.removeAttribute(attribute.name));
    });
  };
  cleanChildren(parsed.body);
  return parsed.body.innerHTML;
}

function getDescriptionHTML(editor) {
  if (!editor) return "";
  return sanitizeDescription(editor.innerHTML).trim();
}

let currentProductSlug = "";
let selectedDetailSize = "P";

// Renderiza os dados da pagina de detalhes conforme o produto selecionado
function renderProduct(slug) {
  if (!PRODUCTS[slug]) return;
  currentProductSlug = slug;
  const product = PRODUCTS[currentProductSlug];
  selectedDetailSize = PRODUCT_SIZES.find((size) => getSizeStock(currentProductSlug, size) > 0) || "P";

  const elements = {
    "detail-img": product.img || PRODUCT_IMAGE_PLACEHOLDER,
    "detail-category": product.category,
    "detail-name": product.name,
    "detail-price": formatBRL(getFinalPrice(product)),
    "detail-installment": "ou 3x de " + formatBRL(getFinalPrice(product) / 3) + " sem juros",
    "detail-badge": product.badge
  };

  Object.entries(elements).forEach(([id, value]) => {
    const element = document.getElementById(id);
    if (!element) return;
    if (id === "detail-img") {
      element.src = value;
      element.alt = product.name;
    } else {
      element.textContent = value;
    }
  });
  if (!product.img) {
    requestProductImage(product.slug).then((src) => {
      if (currentProductSlug === product.slug) {
        const image = document.getElementById("detail-img");
        if (image) image.src = src;
      }
    });
  }

  const description = document.getElementById("detail-desc");
  if (description) {
    const safeHTML = sanitizeDescription(product.desc || "");
    // Older products stored plain text; retain their line breaks when displayed.
    description.innerHTML = safeHTML.includes("<") ? safeHTML : safeHTML.replace(/\r?\n/g, "<br>");
    description.hidden = !description.textContent.trim();
  }

  const percent = getDiscountPercent(product);
  const oldPrice = document.getElementById("detail-old-price");
  const discountBadge = document.getElementById("detail-discount-badge");
  if (oldPrice) {
    oldPrice.hidden = percent <= 0;
    oldPrice.textContent = percent > 0 ? formatBRL(product.price) : "";
  }
  if (discountBadge) {
    discountBadge.hidden = percent <= 0;
    discountBadge.textContent = percent > 0 ? "-" + percent + "%" : "";
  }

  document.querySelectorAll(".detail-size-btn").forEach((button) => {
    const active = button.dataset.size === selectedDetailSize;
    const size = button.dataset.size;
    const stock = getSizeStock(currentProductSlug, size);
    button.disabled = stock <= 0;
    button.setAttribute("aria-pressed", active ? "true" : "false");
    button.className = active
      ? "detail-size-btn px-gutter-md py-2 rounded-sm bg-primary text-on-primary font-mono text-mono-sm"
      : "detail-size-btn px-gutter-md py-2 rounded-sm bg-surface-container-low text-on-surface-variant font-mono text-mono-sm hover:bg-pink-soft";
    if (stock <= 0) button.className += " opacity-50 cursor-not-allowed";
  });
  const selectedSizeLabel = document.getElementById("detail-size-stock");
  if (selectedSizeLabel) {
    const stock = getSizeStock(currentProductSlug, selectedDetailSize);
    selectedSizeLabel.textContent = stock > 0
      ? selectedDetailSize + ": " + stock + " peça(s) em estoque"
      : "Nenhum tamanho disponível";
  }

  const detailAddButton = document.getElementById("detail-add-btn");
  if (detailAddButton) {
    const unavailable = getSizeStock(currentProductSlug, selectedDetailSize) <= 0;
    detailAddButton.disabled = unavailable;
    detailAddButton.querySelector("span:last-child").textContent = unavailable ? "Sem estoque" : "Adicionar à sacola";
  }
}

// Armazenamento persistente do carrinho durante a sessao
function getCart() {
  try {
    const raw = sessionStorage.getItem("ld_cart");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCart(items) {
  sessionStorage.setItem("ld_cart", JSON.stringify(items));
}

function updateBagCount() {
  const total = getCart().reduce((sum, item) => sum + (item.qty || 1), 0);
  const headerCount = document.getElementById("bag-count");
  if (headerCount) headerCount.textContent = String(total);
  const cartCount = document.getElementById("cart-header-count");
  if (cartCount) cartCount.textContent = String(total);
}

function addProductToCart(slug, size, fallback = {}) {
  const product = PRODUCTS[slug];
  if (!product) return false;

  const availableSize = getSizeStock(slug, size);
  if (availableSize <= 0) return false;

  const cart = getCart();
  cart.push({
    slug,
    name: product.name,
    price: getFinalPrice(product),
    size,
    img: product.img || fallback.img || PRODUCT_IMAGE_PLACEHOLDER,
    qty: 1
  });
  saveCart(cart);

  saveAdminCatalog();
  updateBagCount();
  navigate("cart");
  return true;
}

document.addEventListener("click", (event) => {
  const addButton = event.target.closest("[data-add-bag], [data-custom-add]");
  if (!addButton) return;

  event.preventDefault();
  event.stopImmediatePropagation();

  const card = addButton.closest("[data-product-card]");
  if (!card) return;

  const slug = card.dataset.slug;
  if (!slug) return;

  const activeSize = card.querySelector(".size-btn.bg-primary[data-size]")
    || card.querySelector(".size-btn.bg-primary[data-custom-size]");
  const size = card.dataset.selectedSize
    || activeSize?.dataset.size
    || activeSize?.dataset.customSize
    || PRODUCT_SIZES.find((item) => getSizeStock(slug, item) > 0)
    || "P";

  addProductToCart(slug, size, { img: card.querySelector("img")?.src || "" });
}, true);

// Interacoes da vitrine: detalhes, tamanhos, favoritos, filtro e carrinho
document.querySelectorAll("[data-product-card]").forEach((card) => {
  const slug = card.dataset.slug;
  if (!slug || !PRODUCTS[slug]) return;
  let selectedSize = PRODUCT_SIZES.find((size) => getSizeStock(slug, size) > 0) || "P";
  card.dataset.selectedSize = selectedSize;
  card.dataset.audience = "Feminino";
  const image = card.querySelector("img");

  [image, card.querySelector("h3")].forEach((element) => {
    if (!element) return;
    element.classList.add("cursor-pointer");
    element.addEventListener("click", (event) => {
      event.stopPropagation();
      navigate("product", { slug });
    });
  });

  const photoContainer = image?.closest(".relative");
  photoContainer?.classList.add("cursor-pointer");
  photoContainer?.addEventListener("click", (event) => {
    if (event.target.closest("[data-fav-btn]")) return;
    navigate("product", { slug });
  });

  card.querySelectorAll(".size-btn").forEach((button) => {
    button.addEventListener("click", () => {
      selectedSize = button.dataset.size;
      card.dataset.selectedSize = selectedSize;
      card.querySelectorAll(".size-btn").forEach((item) => {
        item.className = "size-btn px-2.5 py-1 rounded-sm bg-surface-container-low text-on-surface-variant font-mono text-mono-sm hover:bg-pink-soft";
      });
      button.className = "size-btn px-2.5 py-1 rounded-sm bg-primary text-on-primary font-mono text-mono-sm";
    });
  });

  const favButton = card.querySelector("[data-fav-btn]");
  favButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    const icon = favButton.querySelector(".material-symbols-outlined");
    const filled = icon.style.fontVariationSettings.includes("1");
    icon.style.fontVariationSettings = filled ? "'FILL' 0" : "'FILL' 1";
  });

  card.querySelector("[data-add-bag]")?.addEventListener("click", () => {
    addProductToCart(slug, selectedSize, { img: image?.src || "" });
  });
});

let activeCategory = "Todos";
let activeAudience = "Todos";

const CLOTHING_CATEGORIES = new Set([
  "Conjuntos", "Leggings", "Tops", "Tops & Blusas", "Macaquinhos",
  "Blusas", "Shorts", "Regatas", "Meias"
]);
const ACCESSORY_CATEGORIES = new Set(["Bolsas", "Acessórios para cabeça"]);

function normalizeCategory(category = "") {
  return category === "Tops & Blusas" ? "Tops" : String(category).replace(" Fitness", "");
}

function getCategoryGroup(category = "") {
  const normalized = normalizeCategory(category);
  if (CLOTHING_CATEGORIES.has(normalized)) return "Roupas";
  if (normalized === "Perfumes") return "Perfumes";
  if (ACCESSORY_CATEGORIES.has(normalized)) return "Acessórios";
  return "";
}

function applyFilter(category = activeCategory) {
  activeCategory = category;
  document.querySelectorAll(".filter-chip").forEach((chip) => {
    const active = chip.dataset.filter === category;
    chip.setAttribute("aria-pressed", active ? "true" : "false");
    chip.classList.toggle("is-active", active);
  });

  document.querySelectorAll("[data-product-card]").forEach((card) => {
    const cardCategory = normalizeCategory(card.dataset.category);
    const categoryMatches = category === "Todos" ||
      (category === "Roupas" || category === "Acessórios"
        ? getCategoryGroup(card.dataset.category) === category
        : category === "Perfumes"
          ? getCategoryGroup(card.dataset.category) === "Perfumes"
          : cardCategory === category);
    const audienceMatches = activeAudience === "Todos" || card.dataset.audience === activeAudience;
    card.hidden = !categoryMatches || !audienceMatches;
  });
}

function applyAudienceFilter(audience) {
  activeAudience = audience;
  document.querySelectorAll(".audience-filter-chip").forEach((chip) => {
    const active = chip.dataset.audienceFilter === audience;
    chip.setAttribute("aria-pressed", active ? "true" : "false");
    chip.classList.toggle("is-active", active);
  });
  applyFilter(activeCategory);
}

document.querySelectorAll(".filter-chip").forEach((chip) => {
  chip.addEventListener("click", () => applyFilter(chip.dataset.filter));
});

document.querySelectorAll(".audience-filter-chip").forEach((chip) => {
  chip.addEventListener("click", () => applyAudienceFilter(chip.dataset.audienceFilter));
});

const filterToggle = document.getElementById("catalog-filter-toggle");
const filterPanel = document.getElementById("catalog-filter-panel");
const closeFilterPanel = () => {
  if (!filterPanel || !filterToggle) return;
  filterPanel.hidden = true;
  filterToggle.setAttribute("aria-expanded", "false");
};

filterToggle?.addEventListener("click", () => {
  if (!filterPanel) return;
  filterPanel.hidden = !filterPanel.hidden;
  filterToggle.setAttribute("aria-expanded", filterPanel.hidden ? "false" : "true");
});
document.getElementById("catalog-filter-close")?.addEventListener("click", closeFilterPanel);
document.addEventListener("click", (event) => {
  if (!event.target.closest(".catalog-filter-wrap")) closeFilterPanel();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeFilterPanel();
});

// Tamanhos e adicao ao carrinho na pagina de produto
document.querySelectorAll(".detail-size-btn").forEach((button) => {
  button.addEventListener("click", () => {
    selectedDetailSize = button.dataset.size;
    document.querySelectorAll(".detail-size-btn").forEach((item) => {
      item.setAttribute("aria-pressed", item === button ? "true" : "false");
      item.className = "detail-size-btn px-gutter-md py-2 rounded-sm bg-surface-container-low text-on-surface-variant font-mono text-mono-sm hover:bg-pink-soft";
    });
    button.className = "detail-size-btn px-gutter-md py-2 rounded-sm bg-primary text-on-primary font-mono text-mono-sm";
    const stock = getSizeStock(currentProductSlug, selectedDetailSize);
    const label = document.getElementById("detail-size-stock");
    if (label) label.textContent = stock > 0 ? selectedDetailSize + ": " + stock + " peça(s) em estoque" : "Tamanho " + selectedDetailSize + " indisponível";
    if (stock <= 0) {
      button.disabled = true;
      button.className += " opacity-50 cursor-not-allowed";
    }
  });
});

document.getElementById("detail-add-btn")?.addEventListener("click", () => {
  const product = PRODUCTS[currentProductSlug];
  if (getSizeStock(currentProductSlug, selectedDetailSize) <= 0) return;
  const cart = getCart();
  cart.push({ slug: currentProductSlug, name: product.name, price: getFinalPrice(product), size: selectedDetailSize, img: product.img || PRODUCT_IMAGE_PLACEHOLDER, qty: 1 });
  saveCart(cart);
  updateBagCount();
  navigate("cart");
});

document.getElementById("detail-go-cart-btn")?.addEventListener("click", () => {
  navigate("cart");
});

// Retorna ao catalogo a partir da pagina de detalhes
document.querySelectorAll('[href*="#catalogo"]').forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    navigate("home");
    requestAnimationFrame(() => document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth" }));
  });
});

// Renderizacao e controle de quantidade no carrinho
function renderCart() {
  const list = document.getElementById("cart-list");
  const subtotalElement = document.getElementById("summary-subtotal");
  const totalElement = document.getElementById("summary-total");
  if (!list) return;

  let cart = getCart();
  updateBagCount();

  if (cart.length === 0) {
    list.innerHTML =
      '<div class="bg-surface-container-lowest rounded-xl border border-outline-variant p-gutter-xl text-center flex flex-col items-center gap-gutter-md">' +
      '<span class="material-symbols-outlined text-primary text-[32px]">shopping_bag</span>' +
      '<p class="font-title text-title-lg text-on-surface">Seu carrinho está vazio</p>' +
      '<p class="font-body text-body-md text-on-surface-variant">Explore o catálogo da LD Fitness &amp; Cheirosa para adicionar suas peças favoritas.</p>' +
      '<button type="button" data-empty-shop class="px-gutter-lg py-2.5 rounded-full bg-primary text-on-primary font-label text-label-lg">Ver roupas de academia</button></div>';
    subtotalElement.textContent = "R$ 0,00";
    totalElement.textContent = "R$ 0,00";
    list.querySelector("[data-empty-shop]").addEventListener("click", () => navigate("home"));
    return;
  }

  let subtotal = 0;
  list.innerHTML = cart.map((item, index) => {
    const qty = item.qty || 1;
    subtotal += item.price * qty;
    return (
      '<article class="bg-surface-container-lowest rounded-lg border border-outline-variant p-gutter-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-gutter-md">' +
      '<div class="flex items-center gap-gutter-md"><img src="' + item.img + '" alt="' + item.name + '" class="w-20 h-24 rounded-md object-cover bg-pink-soft border border-outline-variant shrink-0">' +
      '<div class="flex flex-col gap-gutter-xs"><h3 class="font-title text-title-md text-on-surface">' + item.name + '</h3>' +
      '<p class="font-mono text-mono-sm text-on-surface-variant">Tamanho: ' + item.size + '</p>' +
      '<p class="font-mono text-mono-sm text-primary tabular-nums">' + formatBRL(item.price) + '</p></div></div>' +
      '<div class="flex items-center gap-gutter-md self-end sm:self-center"><div class="inline-flex items-center gap-gutter-sm rounded-full bg-surface-container-low border border-outline-variant px-gutter-sm py-1">' +
      '<button type="button" data-dec="' + index + '" aria-label="Diminuir quantidade" class="w-7 h-7 rounded-full flex items-center justify-center"><span class="material-symbols-outlined text-[16px]">remove</span></button>' +
      '<span class="font-mono text-mono-sm tabular-nums px-1">' + qty + '</span>' +
      '<button type="button" data-inc="' + index + '" aria-label="Aumentar quantidade" class="w-7 h-7 rounded-full flex items-center justify-center"><span class="material-symbols-outlined text-[16px]">add</span></button></div>' +
      '<button type="button" data-del="' + index + '" aria-label="Remover peça" class="w-9 h-9 rounded-full border border-outline-variant text-primary flex items-center justify-center"><span class="material-symbols-outlined text-[18px]">delete</span></button></div></article>'
    );
  }).join("");

  subtotalElement.textContent = formatBRL(subtotal);
  totalElement.textContent = formatBRL(subtotal);

  list.querySelectorAll("[data-inc]").forEach((button) => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.inc);
      const item = cart[index];
      const slug = item.slug || Object.keys(PRODUCTS).find((itemSlug) => PRODUCTS[itemSlug].name === item.name);
      const available = slug ? getSizeStock(slug, item.size) : Infinity;
      if ((item.qty || 1) >= available) return;
      item.qty = (item.qty || 1) + 1;
      saveCart(cart);
      renderCart();
    });
  });

  list.querySelectorAll("[data-dec]").forEach((button) => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.dec);
      if ((cart[index].qty || 1) > 1) cart[index].qty -= 1;
      else cart.splice(index, 1);
      saveCart(cart);
      renderCart();
    });
  });

  list.querySelectorAll("[data-del]").forEach((button) => {
    button.addEventListener("click", () => {
      cart.splice(Number(button.dataset.del), 1);
      saveCart(cart);
      renderCart();
    });
  });
}

// Cria o pedido em texto e abre o WhatsApp da loja
document.getElementById("checkout-whatsapp")?.addEventListener("click", async () => {
  const cart = getCart();
  if (cart.length === 0) {
    showSuccessModal("Adicione pelo menos um produto ao carrinho antes de finalizar o pedido.");
    return;
  }

  const checkoutForm = document.getElementById("checkout-form");
  if (!checkoutForm.reportValidity()) return;

  const customerName = document.getElementById("checkout-name").value.trim();
  const customerPhone = document.getElementById("checkout-phone").value.trim();
  const cep = document.getElementById("checkout-cep").value.trim();
  const address = document.getElementById("checkout-address").value.trim();
  const number = document.getElementById("checkout-number").value.trim();
  const complement = document.getElementById("checkout-complement").value.trim();
  const neighborhood = document.getElementById("checkout-neighborhood").value.trim();
  const city = document.getElementById("checkout-city").value.trim();
  const state = document.getElementById("checkout-state").value.trim().toUpperCase();

  const deliveryAddress = {
    name: customerName,
    phone: customerPhone,
    cep,
    address,
    number,
    complement,
    neighborhood,
    city,
    state
  };

  const lines = cart.map((item) => {
    const quantity = item.qty || 1;
    return "👗 " + item.name +
      "\n   📏 Tamanho: " + item.size +
      "\n   🔢 Quantidade: " + quantity +
      "\n   💰 Valor: " + formatBRL(item.price * quantity);
  });

  const subtotal = cart.reduce((sum, item) => sum + item.price * (item.qty || 1), 0);
  const { data: userData } = await supabaseClient.auth.getUser();
  const localOrderId = "local-" + Date.now().toString(36);
  const localOrder = {
    id: localOrderId,
    created_at: new Date().toISOString(),
    status: "awaiting_whatsapp",
    subtotal,
    total: subtotal,
    delivery_address: deliveryAddress,
    items: cart.map((item) => ({
      slug: item.slug || Object.keys(PRODUCTS).find((slug) => PRODUCTS[slug].name === item.name) || null,
      name: item.name,
      size: item.size,
      quantity: item.qty || 1,
      unit_price: item.price
    }))
  };
  const localOrders = JSON.parse(localStorage.getItem("ld_local_orders") || "[]");
  localOrders.unshift(localOrder);
  localStorage.setItem("ld_local_orders", JSON.stringify(localOrders));

  if (userData?.user) {
    await supabaseClient.from("profiles").upsert({
      id: userData.user.id,
      name: customerName,
      email: userData.user.email,
      phone: customerPhone,
      delivery_address: deliveryAddress
    });
  }

  const orderPayload = {
    status: "awaiting_whatsapp",
    subtotal,
    shipping: 0,
    total: subtotal,
    delivery_address: deliveryAddress
  };
  if (userData?.user) orderPayload.user_id = userData.user.id;

  const { data: order, error: orderError } = await supabaseClient
    .from("orders")
    .insert(orderPayload)
    .select("id")
    .single();

  if (!orderError && order) {
    const localOrders = JSON.parse(localStorage.getItem("ld_local_orders") || "[]");
    const localOrderIndex = localOrders.findIndex((storedOrder) => storedOrder.id === localOrderId);
    if (localOrderIndex >= 0) {
      localOrders[localOrderIndex].supabase_id = order.id;
      localOrders[localOrderIndex].id = order.id;
      localOrders[localOrderIndex].status = "awaiting_whatsapp";
      localStorage.setItem("ld_local_orders", JSON.stringify(localOrders));
    }
    const items = cart.map((item) => ({
      order_id: order.id,
      product_id: null,
      quantity: item.qty || 1,
      size: item.size || "P",
      unit_price: item.price
    }));
    await supabaseClient.from("order_items").insert(items);
  } else if (orderError) {
    console.error("Não foi possível registrar o pedido no banco:", orderError.message);
  }

  const message =
    "✨ Olá, LD Fitness & Cheirosa! ✨\n" +
    "Gostaria de fazer este pedido pelo site 💕\n\n" +
    "🛍️ *MEUS PRODUTOS*\n" +
    lines.join("\n\n") +
    "\n\n💵 *RESUMO DO PEDIDO*\n" +
    "Subtotal: " + formatBRL(subtotal) +
    "\n🚚 Frete: a combinar com a loja pelo WhatsApp" +
    "\n🧾 Total dos produtos: " + formatBRL(subtotal) +
    "\n\n📍 *DADOS PARA ENTREGA*\n" +
    "👤 Nome: " + customerName +
    "\n📱 WhatsApp: " + customerPhone +
    "\n🏠 Endereço: " + address + ", " + number +
    (complement ? " - " + complement : "") +
    "\n🏘️ Bairro: " + neighborhood +
    "\n🌆 Cidade/UF: " + city + "/" + state +
    "\n📮 CEP: " + cep +
    "\n\nAguardo o contato para combinar o frete e finalizar o pedido, por favor! 💖";

  window.open("https://wa.me/5585996706483?text=" + encodeURIComponent(message), "_blank", "noopener,noreferrer");
});

const LOCAL_ORDERS_KEY = "ld_local_orders";
const LOCAL_ORDER_STATUSES_KEY = "ld_local_order_statuses";

function getLocalOrders() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_ORDERS_KEY) || "[]");
  } catch {
    return [];
  }
}

function getLocalOrderStatuses() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_ORDER_STATUSES_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveLocalOrderStatus(orderId, status) {
  const orders = getLocalOrders();
  const order = orders.find((item) => item.id === orderId || item.supabase_id === orderId);
  if (order) {
    order.status = status;
    localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(orders));
  }

  const statuses = getLocalOrderStatuses();
  statuses[String(orderId)] = status;
  if (order?.supabase_id) statuses[String(order.supabase_id)] = status;
  localStorage.setItem(LOCAL_ORDER_STATUSES_KEY, JSON.stringify(statuses));
}

async function loadAdminOrders() {
  const list = document.getElementById("admin-orders-list");
  if (!list) return;

  list.innerHTML =
    '<p class="font-body text-body-md text-on-surface-variant">Carregando pedidos...</p>';

  const { data: remoteOrders, error } = await supabaseClient
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) console.error("Erro ao carregar pedidos:", error.message);

  const localOrders = getLocalOrders();
  const localStatuses = getLocalOrderStatuses();
  const merged = new Map();

  (remoteOrders || []).forEach((order) => {
    const local = localOrders.find((item) => item.supabase_id === order.id || item.id === order.id);
    const effectiveStatus = localStatuses[String(order.id)] ||
      local?.status ||
      order.status ||
      "awaiting_whatsapp";
    merged.set(order.id, {
      ...order,
      status: effectiveStatus,
      items: local?.items || [],
      delivery_address: order.delivery_address || local?.delivery_address || {}
    });
  });
  localOrders.forEach((order) => {
    if (!merged.has(order.id) && !merged.has(order.supabase_id)) {
      merged.set(order.id, {
        ...order,
        status: localStatuses[String(order.id)] || localStatuses[String(order.supabase_id)] || order.status
      });
    }
  });

  const orders = [...merged.values()].sort((a, b) =>
    String(b.created_at || "").localeCompare(String(a.created_at || ""))
  );

  if (!orders.length) {
    list.innerHTML =
      '<div class="p-gutter-xl border border-outline-variant rounded-lg text-center font-body text-body-md text-on-surface-variant">Nenhum pedido registrado.</div>';
    return;
  }

  list.innerHTML = orders.map((order) => {
    const address = order.delivery_address || {};
    const status = order.status || "awaiting_whatsapp";
    const statusLabel = status === "completed"
      ? "Venda concluída"
      : status === "cancelled"
        ? "Pedido encerrado"
        : "Aguardando confirmação";
    const statusClass = status === "completed"
      ? "bg-gold-soft text-secondary"
      : status === "cancelled"
        ? "bg-surface-container text-on-surface-variant"
        : "bg-pink-soft text-primary";
    const items = (order.items || []).map((item) =>
      '<li>' + (item.quantity || 1) + 'x ' + item.name +
      ' — tamanho ' + item.size + ' — ' + formatBRL(Number(item.unit_price || item.price || 0) * (item.quantity || 1)) + '</li>'
    ).join("");
    const pendingActions = status === "awaiting_whatsapp" || status === "pending"
      ? '<div class="flex flex-wrap gap-gutter-sm">' +
        '<button type="button" data-order-complete="' + String(order.id).replace(/"/g, "&quot;") + '" class="px-gutter-md py-2.5 rounded-full bg-primary text-on-primary font-label text-label-sm">Confirmar venda concluída</button>' +
        '<button type="button" data-order-cancel="' + String(order.id).replace(/"/g, "&quot;") + '" class="px-gutter-md py-2.5 rounded-full border border-outline-variant text-on-surface font-label text-label-sm">Encerrar pedido</button>' +
        '</div>'
      : "";

    return (
      '<article class="rounded-lg border border-outline-variant p-gutter-md flex flex-col gap-gutter-md" data-order-id="' + String(order.id).replace(/"/g, "&quot;") + '">' +
      '<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">' +
      '<div><strong class="font-title text-title-md text-on-surface">Pedido #' + String(order.id).slice(0, 8).toUpperCase() + '</strong>' +
      '<p class="font-body text-body-md text-on-surface-variant">' + (order.created_at ? new Date(order.created_at).toLocaleString("pt-BR") : "") + '</p></div>' +
      '<span class="px-gutter-sm py-1 rounded-full font-label text-label-sm ' + statusClass + '">' + statusLabel + '</span></div>' +
      '<div class="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">' +
      '<div><p class="font-label text-label-sm text-on-surface mb-gutter-xs">Produtos</p><ul class="font-body text-body-md text-on-surface-variant list-disc pl-gutter-lg">' +
      (items || "<li>Detalhes disponíveis no WhatsApp</li>") + '</ul></div>' +
      '<div><p class="font-label text-label-sm text-on-surface mb-gutter-xs">Cliente</p>' +
      '<p class="font-body text-body-md text-on-surface-variant">' + (address.name || "Não informado") + '<br>' +
      (address.phone || "Telefone não informado") + '<br>' +
      (address.address ? address.address + ", " + (address.number || "") : "") +
      (address.neighborhood ? "<br>" + address.neighborhood : "") +
      (address.city ? " - " + address.city + "/" + (address.state || "") : "") +
      (address.cep ? "<br>CEP " + address.cep : "") + '</p></div></div>' +
      pendingActions + '</article>'
    );
  }).join("");

  list.querySelectorAll("[data-order-complete]").forEach((button) => {
    button.addEventListener("click", () => finalizeAdminOrder(button.dataset.orderComplete, "completed"));
  });
  list.querySelectorAll("[data-order-cancel]").forEach((button) => {
    button.addEventListener("click", () => finalizeAdminOrder(button.dataset.orderCancel, "cancelled"));
  });
}

async function finalizeAdminOrder(orderId, status) {
  if (!orderId) {
    showSuccessModal("Não foi possível identificar o pedido.");
    return;
  }

  const localOrder = getLocalOrders().find((item) =>
    item.id === orderId || item.supabase_id === orderId
  );
  if (status === "completed" && localOrder?.status !== "completed") {
    for (const item of localOrder?.items || []) {
      const slug = item.slug || Object.keys(PRODUCTS).find((itemSlug) =>
        PRODUCTS[itemSlug].name === item.name
      );
      if (!slug || !PRODUCTS[slug]) continue;
      const quantity = Math.max(1, Number(item.quantity || 1));
      const size = item.size;
      const inventory = adminCatalog.inventory[slug];
      if (!inventory) continue;
      inventory.sizeStock = normalizeSizeStock(inventory.sizeStock, inventory.stock);
      inventory.sizeStock[size] = Math.max(0, Number(inventory.sizeStock[size] || 0) - quantity);
      inventory.stock = PRODUCT_SIZES.reduce((sum, itemSize) => sum + inventory.sizeStock[itemSize], 0);
      PRODUCTS[slug].sizeStock = { ...inventory.sizeStock };
      PRODUCTS[slug].stock = inventory.stock;
      try {
        await saveSupabaseProduct(PRODUCTS[slug], true);
      } catch (error) {
        console.error("Erro ao atualizar estoque:", error);
      }
    }
  }

  saveLocalOrderStatus(orderId, status);
  if (!String(orderId).startsWith("local-")) {
    const { error } = await supabaseClient
      .from("orders")
      .update({ status })
      .eq("id", orderId);
    if (error) console.error("Erro ao atualizar pedido:", error.message);
  }

  saveAdminCatalog();
  await loadAdminOrders();
  showSuccessModal(status === "completed"
    ? "Venda concluída! O estoque dos produtos foi atualizado."
    : "Pedido encerrado. Nenhuma unidade foi retirada do estoque.");
}

document.querySelectorAll("[data-admin-tab]").forEach((button) => {
  button.addEventListener("click", () => {
    const tab = button.dataset.adminTab;
    document.getElementById("admin-products-panel").hidden = tab !== "products";
    document.getElementById("admin-orders-panel").hidden = tab !== "orders";
    document.querySelectorAll("[data-admin-tab]").forEach((tabButton) => {
      const active = tabButton.dataset.adminTab === tab;
      tabButton.className = active
        ? "admin-tab px-gutter-lg py-2.5 rounded-full bg-primary text-on-primary font-label text-label-sm"
        : "admin-tab px-gutter-lg py-2.5 rounded-full border border-outline-variant bg-surface-container-lowest text-on-surface font-label text-label-sm";
    });
    if (tab === "orders") loadAdminOrders();
  });
});

document.getElementById("admin-orders-refresh")?.addEventListener("click", loadAdminOrders);

// Troca entre login e cadastro e simulacao de envio do formulario
function setAuthMode(mode) {
  const nameField = document.getElementById("name-field");
  const forgotLink = document.getElementById("forgot-link");
  const loginTab = document.getElementById("tab-login");
  const registerTab = document.getElementById("tab-register");
  if (!loginTab || !registerTab) return;

  const isRegister = mode === "register";
  nameField.hidden = !isRegister;
  forgotLink.hidden = isRegister;
  loginTab.setAttribute("aria-selected", isRegister ? "false" : "true");
  registerTab.setAttribute("aria-selected", isRegister ? "true" : "false");
  loginTab.className = isRegister
    ? "py-2 rounded-full text-on-surface-variant font-label text-label-sm transition-colors duration-state-change ease-state-change hover:text-primary"
    : "py-2 rounded-full bg-primary text-on-primary font-label text-label-sm transition-colors duration-state-change ease-state-change";
  registerTab.className = isRegister
    ? "py-2 rounded-full bg-primary text-on-primary font-label text-label-sm transition-colors duration-state-change ease-state-change"
    : "py-2 rounded-full text-on-surface-variant font-label text-label-sm transition-colors duration-state-change ease-state-change hover:text-primary";
  document.getElementById("auth-title").textContent = isRegister ? "Crie sua conta" : "Bem-vinda de volta";
  document.getElementById("auth-subtitle").textContent = isRegister
    ? "Cadastre-se com e-mail para salvar seus looks favoritos."
    : "Acesse sua conta para acompanhar pedidos e favoritos.";
  document.getElementById("auth-submit-label").textContent = isRegister ? "Criar minha conta" : "Entrar na conta";
  document.getElementById("auth-feedback").hidden = true;
}

document.getElementById("tab-login")?.addEventListener("click", () => setAuthMode("login"));
document.getElementById("tab-register")?.addEventListener("click", () => setAuthMode("register"));

document.getElementById("toggle-pass")?.addEventListener("click", () => {
  const input = document.getElementById("auth-password");
  const icon = document.querySelector("#toggle-pass .material-symbols-outlined");
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  icon.textContent = show ? "visibility_off" : "visibility";
});

document.getElementById("forgot-link")?.addEventListener("click", async (event) => {
  event.preventDefault();
  const email = document.getElementById("auth-email").value.trim().toLowerCase();
  const feedback = document.getElementById("auth-feedback");
  if (!email) {
    feedback.textContent = "Informe seu e-mail antes de solicitar a recuperação.";
    feedback.hidden = false;
    return;
  }

  const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin + "/#auth"
  });

  feedback.textContent = error
    ? "Não foi possível enviar o e-mail: " + error.message
    : "E-mail de recuperação enviado. Confira sua caixa de entrada.";
  feedback.hidden = false;
});

function confirmAuth(message) {
  const feedback = document.getElementById("auth-feedback");
  feedback.textContent = message;
  feedback.hidden = false;
  setTimeout(closeAuthModal, 900);
}

async function loadCustomerAccount(user) {
  const account = document.getElementById("customer-account");
  const nameElement = document.getElementById("customer-account-name");
  const ordersElement = document.getElementById("customer-orders");
  if (!account || !nameElement || !ordersElement) return;

  const { data: profile } = await supabaseClient
    .from("profiles")
    .select("name")
    .eq("id", user.id)
    .maybeSingle();

  nameElement.textContent = profile?.name || user.email;
  account.hidden = false;

  const { data: orders } = await supabaseClient
    .from("orders")
    .select("id, status, total, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(10);

  ordersElement.innerHTML = orders?.length
    ? orders.map((order) =>
        '<div class="rounded-md border border-outline-variant p-gutter-sm">' +
        '<strong class="font-label text-label-sm text-on-surface">Pedido #' + String(order.id).slice(0, 8).toUpperCase() + '</strong>' +
        '<p class="font-body text-body-md text-on-surface-variant">' + formatBRL(Number(order.total)) + ' • ' + (order.status || "Pendente") + '</p>' +
        '</div>'
      ).join("")
    : '<p class="font-body text-body-md text-on-surface-variant">Nenhuma compra registrada.</p>';
}

document.getElementById("auth-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = document.getElementById("auth-email").value.trim().toLowerCase();
  const password = document.getElementById("auth-password").value;
  const name = document.getElementById("auth-name").value.trim();
  const isRegister = !document.getElementById("name-field").hidden;
  const feedback = document.getElementById("auth-feedback");

  if (isRegister && ADMIN_EMAILS.includes(email)) {
    feedback.textContent = "Este e-mail pertence à área administrativa.";
    feedback.hidden = false;
    return;
  }

  if (isRegister && password.length < 6) {
    feedback.textContent = "A senha deve ter pelo menos 6 caracteres.";
    feedback.hidden = false;
    return;
  }

  const result = isRegister
    ? await supabaseClient.auth.signUp({
        email,
        password,
        options: { data: { name } }
      })
    : await supabaseClient.auth.signInWithPassword({ email, password });

  if (result.error) {
    feedback.textContent = result.error.message;
    feedback.hidden = false;
    return;
  }

  if (isRegister) {
    const identities = result.data.user?.identities;
    if (result.data.user && Array.isArray(identities) && identities.length === 0) {
      feedback.textContent = "Este e-mail já possui uma conta cadastrada.";
      await supabaseClient.auth.signOut();
      feedback.hidden = false;
      return;
    }

    const user = result.data.user;
    if (user) {
      await supabaseClient.from("profiles").upsert({
        id: user.id,
        name,
        email
      });
    }

    feedback.textContent = "Conta criada! Confirme o e-mail, se solicitado.";
    feedback.hidden = false;
    return;
  }

  const user = result.data.user;
  await supabaseClient.from("profiles").upsert({
    id: user.id,
    name: user.user_metadata?.name || name || "",
    email
  });

  const { data: admin } = await supabaseClient
    .from("app_admins")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (admin) {
    adminAccessVerified = true;
    feedback.textContent = "Acesso administrativo confirmado!";
    feedback.hidden = false;
    setTimeout(() => navigate("admin"), 600);
  } else {
    await loadCustomerAccount(user);
    confirmAuth("Login realizado!");
  }
});

document.getElementById("customer-logout")?.addEventListener("click", async () => {
  await supabaseClient.auth.signOut();
  adminAccessVerified = false;
  document.getElementById("customer-account").hidden = true;
  closeAuthModal();
});

// Aplicacao das alteracoes administrativas na vitrine
function applyCatalogToVitrine() {
  const grid = document.getElementById("product-grid");
  if (!grid) return;

  document.querySelectorAll("[data-product-card]").forEach((card) => {
    const slug = card.dataset.slug;
    if (!slug) return;
    card.dataset.slug = slug;
    if (adminCatalog.deleted.includes(slug) || !PRODUCTS[slug]) {
      card.remove();
      return;
    }

    const product = PRODUCTS[slug];
    const inventory = adminCatalog.inventory[slug] || { stock: 12, removed: false };
    const removed = inventory.removed;
    card.hidden = removed;
    if (removed) return;

    card.dataset.name = product.name;
    card.dataset.price = String(getFinalPrice(product));
    card.dataset.category = product.category === "Tops & Blusas" ? "Tops" : product.category.replace(" Fitness", "");
    card.dataset.audience = product.audience || "Feminino";

    const image = card.querySelector("img");
    const title = card.querySelector("h3");
    const price = card.querySelector("header > span");
    const addButton = card.querySelector("[data-add-bag]");

    if (image) {
      prepareProductImage(image, product);
    }
    if (title) title.textContent = product.name;
    if (price) price.innerHTML = getPriceMarkup(product).replace("font-mono text-mono-sm text-primary whitespace-nowrap", "font-mono text-mono-sm text-primary tabular-nums whitespace-nowrap");
    if (addButton) {
      addButton.disabled = inventory.stock <= 0;
      addButton.innerHTML = inventory.stock <= 0
        ? '<span class="material-symbols-outlined text-[18px]" aria-hidden="true">inventory_2</span><span>Sem estoque</span>'
        : '<span class="material-symbols-outlined text-[18px]" aria-hidden="true">shopping_bag</span><span>Adicionar à sacola</span>';
    }
  });

  grid.querySelectorAll(".custom-product-card").forEach((card) => card.remove());

  adminCatalog.custom.forEach((product) => {
    if (adminCatalog.inventory[product.slug]?.removed) return;
    const stock = getProductStock(product.slug);
    const firstAvailableSize = PRODUCT_SIZES.find((size) =>
      getSizeStock(product.slug, size) > 0
    ) || "P";
    const card = document.createElement("article");
    card.className = "custom-product-card h-full bg-surface-container-lowest rounded-lg border border-outline-variant p-gutter-md flex flex-col justify-between gap-gutter-md transition-colors duration-surface-enter ease-surface-enter hover:border-gold-accent";
    card.dataset.productCard = "true";
    card.dataset.slug = product.slug;
    card.dataset.category = product.category;
    card.dataset.name = product.name;
    card.dataset.price = String(getFinalPrice(product));
    card.dataset.audience = product.audience || "Feminino";
    card.innerHTML =
      '<div class="flex flex-col gap-gutter-sm">' +
      '<div class="relative aspect-[3/4] rounded-md bg-pink-soft overflow-hidden"><img src="' + (product.img || PRODUCT_IMAGE_PLACEHOLDER) + '" alt="' + product.name + '" loading="lazy" decoding="async" class="w-full h-full object-cover"><span class="absolute top-3 left-3 px-gutter-sm py-1 rounded-full bg-pink-soft border border-gold-accent text-secondary font-label text-label-sm">Novo</span></div>' +
      '<header class="flex items-start justify-between gap-gutter-sm pt-gutter-xs"><h3 class="font-title text-title-md text-on-surface cursor-pointer">' + product.name + '</h3>' + getPriceMarkup(product) + '</header>' +
      '<div class="flex items-center gap-gutter-xs" data-custom-size-group>' +
      PRODUCT_SIZES.map((size) => {
        const stock = getSizeStock(product.slug, size);
        return '<button type="button" data-custom-size="' + size + '" class="size-btn px-2.5 py-1 rounded-sm ' + (size === firstAvailableSize ? "bg-primary text-on-primary" : "bg-surface-container-low text-on-surface-variant") + ' font-mono text-mono-sm"' + (stock <= 0 ? " disabled" : "") + ">" + size + "</button>";
      }).join("") +
      '</div>' +
      '<div class="font-body text-body-md text-on-surface-variant">Estoque: ' + stock + '</div></div>' +
      '<footer><button type="button" data-custom-add class="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2.5 rounded-full bg-primary text-on-primary font-label text-label-lg hover:bg-primary-container"' + (stock <= 0 ? " disabled" : "") + '><span class="material-symbols-outlined text-[18px]">shopping_bag</span><span>' + (stock <= 0 ? "Sem estoque" : "Adicionar à sacola") + '</span></button></footer>';
    grid.appendChild(card);

    const productImage = card.querySelector("img");
    if (productImage) prepareProductImage(productImage, product);

    card.querySelector("h3")?.addEventListener("click", () => navigate("product", { slug: product.slug }));
    card.querySelector("img")?.closest(".relative")?.addEventListener("click", (event) => {
      if (event.target.closest("[data-fav-btn]")) return;
      navigate("product", { slug: product.slug });
    });
    let customSelectedSize = PRODUCT_SIZES.find((size) => getSizeStock(product.slug, size) > 0) || "P";
    card.dataset.selectedSize = customSelectedSize;
    card.querySelectorAll("[data-custom-size]").forEach((button) => {
      button.addEventListener("click", () => {
        customSelectedSize = button.dataset.customSize;
        card.dataset.selectedSize = customSelectedSize;
        card.querySelectorAll("[data-custom-size]").forEach((item) => {
          item.className = "size-btn px-2.5 py-1 rounded-sm bg-surface-container-low text-on-surface-variant font-mono text-mono-sm";
        });
        button.className = "size-btn px-2.5 py-1 rounded-sm bg-primary text-on-primary font-mono text-mono-sm";
      });
    });
    card.querySelector("[data-custom-add]")?.addEventListener("click", () => {
      addProductToCart(product.slug, customSelectedSize, { img: product.img });
    });
  });

  applyFilter();
  updateFilterCount();
}

function updateFilterCount() {
  const countChip = document.querySelector('[data-filter="Todos"]');
  if (!countChip) return;
  const activeCount = Object.keys(PRODUCTS).filter((slug) => !adminCatalog.inventory[slug]?.removed).length;
  const label = countChip.querySelector("span");
  if (label) label.textContent = "Ver todos os produtos (" + activeCount + ")";
  const emptyMessage = document.getElementById("catalog-empty");
  if (emptyMessage) emptyMessage.hidden = activeCount > 0;
}

let selectedPhotoData = "";

// Painel: formulario de novo produto
document.getElementById("admin-photo-file")?.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  selectedPhotoData = await compressImageFile(file);
  const preview = document.getElementById("admin-photo-preview");
  preview.style.backgroundImage = "url('" + selectedPhotoData + "')";
  preview.classList.remove("hidden");
});

document.getElementById("admin-photo-url")?.addEventListener("input", (event) => {
  selectedPhotoData = "";
  const preview = document.getElementById("admin-photo-preview");
  if (event.target.value) {
    preview.style.backgroundImage = "url('" + event.target.value + "')";
    preview.classList.remove("hidden");
  } else {
    preview.classList.add("hidden");
  }
});

document.querySelectorAll("[data-description-format]").forEach((button) => {
  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.addEventListener("click", () => {
    const editor = document.getElementById("admin-description");
    if (!editor) return;
    editor.focus();
    document.execCommand(button.dataset.descriptionFormat, false);
  });
});

document.getElementById("admin-add-form")?.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = document.getElementById("admin-name").value.trim();
  const category = document.getElementById("admin-category").value;
  const audience = document.getElementById("admin-audience").value;
  const price = Number(document.getElementById("admin-price").value);
  const discountEnabled = document.getElementById("admin-discount-enabled").value === "true";
  const discountPercent = Number(document.getElementById("admin-discount-percent").value);
  const sizeStock = {
    P: Number(document.getElementById("admin-stock-p").value),
    M: Number(document.getElementById("admin-stock-m").value),
    G: Number(document.getElementById("admin-stock-g").value),
    GG: Number(document.getElementById("admin-stock-gg").value)
  };
  const stock = PRODUCT_SIZES.reduce((sum, size) => sum + sizeStock[size], 0);
  const urlPhoto = document.getElementById("admin-photo-url").value.trim();
  const description = getDescriptionHTML(document.getElementById("admin-description"));
  const img = selectedPhotoData || urlPhoto || "https://placehold.co/600x800/FFECEF/A12056?text=LD+Fitness";
  const slug = "produto-" + Date.now().toString(36);

  const product = {
    slug,
    name,
    category,
    audience,
    subtitle: category,
    price,
    discountEnabled,
    discountPercent,
    stock,
    sizeStock,
    badge: "Novo",
    img,
    desc: description
  };

  saveSupabaseProduct(product)
    .then(async () => {
      adminCatalog.custom.push(product);
      adminCatalog.inventory[slug] = { stock, sizeStock: { ...sizeStock }, removed: false };
      PRODUCTS[slug] = product;
      saveAdminCatalog();
      event.target.reset();
      document.getElementById("admin-description").innerHTML = "";
      selectedPhotoData = "";
      document.getElementById("admin-photo-preview").classList.add("hidden");
      showSuccessModal(name + " foi publicado na vitrine e já está disponível para os clientes.");
      await loadSupabaseProducts();
    })
    .catch((error) => {
      console.error(error);
      showSuccessModal("Não foi possível publicar: " + error.message);
    });
});

function renderAdmin() {
  const inventory = document.getElementById("admin-inventory");
  if (!inventory) return;

  const lookSlug = document.getElementById("admin-home-look-slug");
  if (lookSlug) {
    lookSlug.innerHTML = Object.entries(PRODUCTS).map(([slug, product]) =>
      '<option value="' + slug + '"' + (slug === homeLookConfig.slug ? " selected" : "") + ">" +
      product.name + "</option>"
    ).join("");
  }

  const allProducts = [
    ...Object.entries(PRODUCTS)
      .filter(([slug]) => !adminCatalog.deleted.includes(slug))
      .filter(([slug]) => !adminCatalog.inventory[slug]?.removed)
      .filter(([slug]) => !adminCatalog.custom.some((item) => item.slug === slug))
      .map(([slug, product]) => ({ slug, ...product })),
    ...adminCatalog.custom.filter((product) =>
      !adminCatalog.inventory[product.slug]?.removed
    )
  ];

  inventory.innerHTML = allProducts.map((product) => {
    const state = adminCatalog.inventory[product.slug] || { stock: 12, removed: false };
    const sizeStock = normalizeSizeStock(state.sizeStock, state.stock);
    return (
      '<article class="admin-inventory-card" data-admin-slug="' + product.slug + '">' +
      '<img src="' + (product.img || PRODUCT_IMAGE_PLACEHOLDER) + '" alt="' + product.name + '" loading="lazy" decoding="async">' +
      '<div><strong class="font-title text-title-md text-on-surface">' + product.name + '</strong>' +
      '<p class="font-body text-body-md text-on-surface-variant">' + product.category + '</p>' +
      '<div class="admin-inventory-controls">' +
      '<input data-edit-name aria-label="Nome" value="' + product.name.replace(/"/g, "&quot;") + '">' +
      '<input data-edit-price aria-label="Preço" type="number" min="0" step="0.01" value="' + product.price + '">' +
      '<select data-edit-discount aria-label="Desconto"><option value="false"' + (!product.discountEnabled ? " selected" : "") + '>Sem desconto</option><option value="true"' + (product.discountEnabled ? " selected" : "") + '>Com desconto</option></select>' +
      '<input data-edit-discount-percent aria-label="Porcentagem de desconto" type="number" min="0" max="90" step="1" value="' + getDiscountPercent(product) + '">' +
      '<div class="grid grid-cols-4 gap-gutter-xs">' +
      PRODUCT_SIZES.map((size) => '<label class="admin-field">' + size + '<input data-edit-stock-' + size.toLowerCase() + ' aria-label="Estoque ' + size + '" type="number" min="0" step="1" value="' + sizeStock[size] + '"></label>').join("") +
      '</div>' +
      '<input data-edit-photo aria-label="URL da foto" value="' + (product.img || "").replace(/"/g, "&quot;") + '">' +
      '<select data-edit-audience aria-label="Público"><option value="Feminino"' + ((product.audience || "Feminino") === "Feminino" ? " selected" : "") + '>Feminino</option><option value="Masculino"' + ((product.audience || "Feminino") === "Masculino" ? " selected" : "") + '>Masculino</option></select>' +
      '</div></div>' +
      '<div class="flex flex-col sm:flex-row lg:flex-col gap-gutter-xs">' +
      '<button type="button" data-admin-save class="px-gutter-md py-2 rounded-full bg-primary text-on-primary font-label text-label-sm">Salvar</button>' +
      '<button type="button" data-admin-remove class="px-gutter-md py-2 rounded-full border border-outline-variant text-primary font-label text-label-sm">Remover</button>' +
      '</div></article>'
    );
  }).join("");

  inventory.querySelectorAll("[data-admin-slug]").forEach((card) => {
    const product = allProducts.find((item) => item.slug === card.dataset.adminSlug);
    const image = card.querySelector("img");
    if (product && image) prepareProductImage(image, product);
  });

  const activeCount = allProducts.filter((product) => !adminCatalog.inventory[product.slug]?.removed).length;
  const stockCount = allProducts.reduce((sum, product) => sum + (adminCatalog.inventory[product.slug]?.removed ? 0 : Number(adminCatalog.inventory[product.slug]?.stock || 0)), 0);
  document.getElementById("admin-active-count").textContent = String(activeCount);
  document.getElementById("admin-stock-count").textContent = String(stockCount);
  document.getElementById("admin-custom-count").textContent = String(adminCatalog.custom.length);

  inventory.querySelectorAll("[data-admin-save]").forEach((button) => {
    button.addEventListener("click", async () => {
      const card = button.closest("[data-admin-slug]");
      const slug = card.dataset.adminSlug;
      const name = card.querySelector("[data-edit-name]").value.trim();
      const price = Number(card.querySelector("[data-edit-price]").value);
      const discountEnabled = card.querySelector("[data-edit-discount]").value === "true";
      const discountPercent = Number(card.querySelector("[data-edit-discount-percent]").value);
      const sizeStock = {};
      PRODUCT_SIZES.forEach((size) => {
        sizeStock[size] = Number(card.querySelector("[data-edit-stock-" + size.toLowerCase() + "]").value);
      });
      const stock = PRODUCT_SIZES.reduce((sum, size) => sum + sizeStock[size], 0);
      const img = card.querySelector("[data-edit-photo]").value.trim();
      const audience = card.querySelector("[data-edit-audience]").value;

      if (!name || price < 0 || stock < 0 || discountPercent < 0 || discountPercent > 90) return;
      adminCatalog.inventory[slug] = { ...adminCatalog.inventory[slug], stock, sizeStock };

      const custom = adminCatalog.custom.find((item) => item.slug === slug);
      if (custom) {
        Object.assign(custom, { name, price, img, audience, sizeStock, stock, discountEnabled, discountPercent });
      } else {
        adminCatalog.overrides[slug] = { ...(adminCatalog.overrides[slug] || {}), name, price, img, audience, discountEnabled, discountPercent };
      }
      const product = adminCatalog.custom.find((item) => item.slug === slug) || {
        slug,
        name,
        category: PRODUCTS[slug]?.category || "Conjuntos",
        audience,
        subtitle: PRODUCTS[slug]?.subtitle || "",
        desc: PRODUCTS[slug]?.desc || "",
        price,
        discountEnabled,
        discountPercent,
        stock,
        sizeStock,
        img
      };
      product.stock = stock;
      product.sizeStock = sizeStock;
      product.discountEnabled = discountEnabled;
      product.discountPercent = discountPercent;

      try {
        await saveSupabaseProduct(product, true);
        saveAdminCatalog();
        applyCatalogToVitrine();
        showSuccessModal("Alterações de " + name + " salvas no Supabase.");
      } catch (error) {
        console.error(error);
        showSuccessModal("Não foi possível salvar: " + error.message);
      }
    });
  });

  inventory.querySelectorAll("[data-admin-remove]").forEach((button) => {
    button.addEventListener("click", () => {
      const card = button.closest("[data-admin-slug]");
      const slug = card.dataset.adminSlug;
      const product = adminCatalog.custom.find((item) => item.slug === slug) || PRODUCTS[slug];
      showConfirmModal(
        "Remover " + (product?.name || "produto") + "?",
        "Esta ação removerá o produto definitivamente da vitrine.",
        async () => {
          const customIndex = adminCatalog.custom.findIndex((item) => item.slug === slug);
          if (customIndex >= 0) {
            adminCatalog.custom.splice(customIndex, 1);
            delete adminCatalog.inventory[slug];
            delete PRODUCTS[slug];
          } else {
            adminCatalog.deleted.push(slug);
            delete PRODUCTS[slug];
            delete adminCatalog.inventory[slug];
          }
          try {
            await saveSupabaseProduct({
              slug,
              name: product?.name || "Produto",
              category: product?.category || "Conjuntos",
              audience: product?.audience || "Feminino",
              subtitle: product?.subtitle || "",
              desc: product?.desc || "",
              price: product?.price || 0,
              stock: 0,
              sizeStock: { P: 0, M: 0, G: 0, GG: 0 },
              img: product?.img || ""
            }, false);
            saveAdminCatalog();
            await loadSupabaseProducts();
            showSuccessModal("Produto removido da vitrine.");
          } catch (error) {
            console.error(error);
            showSuccessModal("Não foi possível remover: " + error.message);
          }
        }
      );
    });
  });
}

let confirmAction = null;

function showConfirmModal(title, message, onConfirm) {
  document.getElementById("confirm-title").textContent = title;
  document.getElementById("confirm-message").textContent = message;
  document.getElementById("confirm-modal").hidden = false;
  confirmAction = onConfirm;
}

function closeConfirmModal() {
  document.getElementById("confirm-modal").hidden = true;
  confirmAction = null;
}

document.getElementById("confirm-cancel")?.addEventListener("click", closeConfirmModal);
document.getElementById("confirm-ok")?.addEventListener("click", () => {
  if (confirmAction) confirmAction();
  closeConfirmModal();
});
document.getElementById("confirm-modal")?.addEventListener("click", (event) => {
  if (event.target === event.currentTarget) closeConfirmModal();
});

function showSuccessModal(message) {
  document.getElementById("success-message").textContent = message;
  document.getElementById("success-modal").hidden = false;
}

function closeSuccessModal() {
  document.getElementById("success-modal").hidden = true;
}

document.getElementById("success-ok")?.addEventListener("click", closeSuccessModal);
document.getElementById("success-modal")?.addEventListener("click", (event) => {
  if (event.target === event.currentTarget) closeSuccessModal();
});

document.getElementById("admin-logout")?.addEventListener("click", async () => {
  await supabaseClient.auth.signOut();
  adminAccessVerified = false;
  adminAccessPromise = null;
  navigate("home");
});

document.getElementById("admin-home-look-save")?.addEventListener("click", async () => {
  try {
    await saveHomeLookConfig();
    showSuccessModal("Look da tela inicial atualizado.");
  } catch (error) {
    console.error(error);
    showSuccessModal("Não foi possível atualizar o destaque: " + error.message);
  }
});

document.getElementById("admin-home-look-image")?.addEventListener("input", (event) => {
  homeLookUploadedImage = "";
  const preview = document.getElementById("admin-home-look-preview");
  if (!preview) return;
  if (event.target.value) {
    preview.style.backgroundImage = "url('" + event.target.value + "')";
    preview.classList.remove("hidden");
  } else {
    preview.classList.add("hidden");
  }
});

document.getElementById("admin-home-look-file")?.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  homeLookUploadedImage = await compressImageFile(file);
  const preview = document.getElementById("admin-home-look-preview");
  if (preview) {
    preview.style.backgroundImage = "url('" + homeLookUploadedImage + "')";
    preview.classList.remove("hidden");
  }
});

// Fecha o modal sem sair da pagina que estava aberta
function closeAuthModal() {
  navigate(authReturnRoute, { slug: authReturnSlug });
}

document.getElementById("close-auth")?.addEventListener("click", closeAuthModal);

document.getElementById("page-auth")?.addEventListener("click", (event) => {
  if (event.target === event.currentTarget) {
    closeAuthModal();
  }
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !pages.auth.hidden) {
    closeAuthModal();
  }
});

// Inicializacao da aplicacao
updateBagCount();
applyAudienceFilter("Todos");
applyCatalogToVitrine();
renderAdmin();
loadSupabaseProducts().then(routeFromHash);
loadHomeLookConfig();

supabaseClient.auth.onAuthStateChange((_event, session) => {
  adminAccessVerified = false;
  adminAccessPromise = null;
  if (!session) {
    sessionStorage.removeItem("ld_is_admin");
    const account = document.getElementById("customer-account");
    if (account) account.hidden = true;
  } else {
    loadCustomerAccount(session.user);
  }
});
