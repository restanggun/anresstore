"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, ShoppingCart } from "lucide-react";
import { Button, SearchField, SearchSubmit } from "@anres/ui";
import { Input } from "@/components/ui/input";
import { TextGenerateEffect } from "@/components/ui/text-generate-effect";
import { useReveal } from "@/components/ui/use-reveal";
import { gameArtwork, gameCoverArtwork, gameDevelopers, socialArtwork } from "./catalog-product-card";
import { PaymentCheckout } from "./payment-checkout";
import { PremiumCheckout } from "./premium-checkout";
import { initCart, readCart, writeCart } from "@/lib/cart";
import { useCheckoutEmail } from "./use-checkout-email";
import { apiUrl } from "@/lib/auth-api";
import "./catalog-flow.css";
import "./catalog-system.css";
import "./catalog-refresh.css";
import { CatalogOverview } from "./catalog-overview";
import { CatalogBrowse } from "./catalog-browse";
import { SocialOrderFields, socialTargetValid } from "./social-order-fields";
import { TaskOrderFields, taskUnitNames } from "./task-order-fields";
import { CatalogVariants } from "./catalog-variants";
import { ProductTerms } from "./product-terms";
import { usePremiumProductRule } from "./use-premium-product-rule";
import { StreamingProductNotes } from "./streaming-product-notes";
import { FlashSaleInfo } from "./flash-sale-info";
import { FlashSale } from "./flash-sale";
import { ProductReviews, ShareProductLink, type ReviewCategory } from "./product-reviews";
import { catalogProductTitle, currentPrice, isPromotionActive, tidyVariants, type CatalogItem, type CatalogProduct, type CatalogFeed } from "@/lib/catalog";

type Kind = "Top up game" | "PPOB" | "Booster media sosial" | "Aplikasi premium" | "Joki tugas";
type LiveProduct = CatalogItem;
const choices: Record<Kind, string[]> = { "Top up game": ["Mobile Legends", "Free Fire", "Roblox", "PUBG Mobile", "Genshin Impact", "Valorant"], "PPOB": ["Pulsa", "Paket data", "Token listrik", "E-wallet"], "Booster media sosial": ["Instagram", "TikTok", "YouTube", "Facebook"], "Aplikasi premium": ["ChatGPT", "Claude", "Netflix", "Disney+", "Canva", "Spotify"], "Joki tugas": ["Artikel", "Makalah", "Tesis", "Skripsi", "Esai", "Laporan"] };
export const categorySlugs: Record<Kind, string> = { "Top up game": "top-up-game", "PPOB": "ppob", "Booster media sosial": "sosial-media", "Aplikasi premium": "aplikasi-premium", "Joki tugas": "format-tugas" };
const reviewCategories: Record<Kind, ReviewCategory> = { "Top up game": "game", "PPOB": "prepaid", "Booster media sosial": "social", "Aplikasi premium": "apps", "Joki tugas": "tasks" };
export const slugify = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const sourceFor = (kind: string | null) => kind === "Top up game" ? "game" : kind === "PPOB" ? "prepaid" : kind === "Aplikasi premium" ? "apps" : kind === "Booster media sosial" ? "social" : "tasks";
const money = (n: number) => `Rp${n.toLocaleString("id-ID")}`;
export function Catalog({ initialCategory = "Semua", initialQuery = "", initialProduct = "", initialProductSlug = "", initialVariant = "" }: { initialCategory?: string; initialQuery?: string; initialProduct?: string; initialProductSlug?: string; initialVariant?: string }) {
 const router = useRouter(); const reduce = useReducedMotion(); const reveal = useReveal();
 const [kind] = useState<Kind | null>(initialCategory in choices ? initialCategory as Kind : null);
 const [product, setProduct] = useState(initialProduct); const [query, setQuery] = useState(initialQuery); const [step, setStep] = useState(initialProduct || initialProductSlug ? 1 : 0);
 const progressRef = useRef<HTMLElement>(null); const previousStep = useRef(step);
 const [customerEmail, setCustomerEmail] = useState("");
 const { accountEmail, loading: emailLoading } = useCheckoutEmail();
 const checkoutEmail = accountEmail ?? customerEmail;
 const [variant, setVariant] = useState(""); const [target, setTarget] = useState(""); const [targetZone, setTargetZone] = useState(""); const [contact, setContact] = useState("");
 const [socialQuantity, setSocialQuantity] = useState(0);
 const [catalogItems, setCatalogItems] = useState<LiveProduct[]>([]); const [catalogState, setCatalogState] = useState<"loading" | "ready" | "error">("loading");
 const [reload, setReload] = useState(0);
 const [productTerms, setProductTerms] = useState<string>();
 const [searchProducts, setSearchProducts] = useState<CatalogProduct[]>([]);
 const [flashOffers, setFlashOffers] = useState<(CatalogItem & {category: Kind})[]>([]);
 const [searchState, setSearchState] = useState<"loading" | "ready" | "error">("loading");
 const [now,setNow] = useState(0); const clockOffset = useRef(0);
 const scrollToResults = () => {
  const results = document.getElementById("catalog-results") ?? document.getElementById("catalog-browse");
  results?.focus({ preventScroll: true });
  results?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
 };
 useEffect(() => {
  if (!initialQuery.trim()) return;
  const results = document.getElementById("catalog-results");
  results?.focus({ preventScroll: true });
  results?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
 }, [initialQuery, reduce]);
 useEffect(() => { const tick=()=>setNow(Date.now()+clockOffset.current); tick(); const timer=window.setInterval(tick,1000); return()=>window.clearInterval(timer); },[]);
 const gameFlow = kind === "Top up game";
 const liveKind = !!kind;
 const mobileLegendsDestinationValid = product !== "Mobile Legends" || (/^[0-9]+$/.test(target.trim()) && /^[0-9]+$/.test(targetZone.trim()));
 useEffect(() => {
  if (step > 0) return;
  const controller = new AbortController();
  const sources = [["game", "Top up game"], ["prepaid", "PPOB"], ["apps", "Aplikasi premium"], ["social", "Booster media sosial"], ["tasks", "Joki tugas"]] as const;
  setSearchState("loading");
  const refresh=()=>{Promise.allSettled(sources.map(async ([source, category]) => {
   const response = await fetch(`${apiUrl}/catalog/${source}`, {signal: controller.signal, cache:"no-store"});
   if (!response.ok) throw new Error();
   const data = await response.json() as CatalogFeed;
   if (!Array.isArray(data.products) || data.products.some(item => typeof item.name !== "string")) throw new Error();
   if (Number.isFinite(Date.parse(data.serverTime))) clockOffset.current=Date.parse(data.serverTime)-Date.now();
   return { products: data.products.map(item => ({...item, category})), items: data.items.map(item => ({...item, category})) };
  })).then(results => {
   if (controller.signal.aborted) return;
   setSearchProducts(results.flatMap(result => result.status === "fulfilled" ? result.value.products : []));
   setFlashOffers(results.flatMap(result => result.status === "fulfilled" ? result.value.items : []));
   setSearchState(results.some(result => result.status === "rejected") ? "error" : "ready");
  });
  };
  refresh();
  const timer=window.setInterval(()=>{if(document.visibilityState==="visible")refresh();},30000);
  window.addEventListener("focus",refresh);
  return () => {controller.abort();window.clearInterval(timer);window.removeEventListener("focus",refresh);};
 }, [kind, reload, step]);
 useEffect(() => {
  if (step === 0) return;
  if (!liveKind) return;
  const controller = new AbortController(); setCatalogState("loading"); setVariant(""); setCatalogItems([]);
  let initialized=false;
  const refresh=()=>{fetch(`${apiUrl}/catalog/${sourceFor(kind)}`, { signal: controller.signal, cache:"no-store" })
   .then(response => { if (!response.ok) throw new Error(); return response.json(); })
   .then((data: CatalogFeed) => {
    if (controller.signal.aborted) return;
    if (!Array.isArray(data.items) || data.items.some(item => typeof item.code !== "string" || typeof item.product !== "string" || typeof item.productSlug !== "string" || !Number.isSafeInteger(item.price) || item.price <= 0)) throw new Error();
    if (Number.isFinite(Date.parse(data.serverTime))) {clockOffset.current=Date.parse(data.serverTime)-Date.now();setNow(Date.now()+clockOffset.current);}
    const resolvedProduct = initialProductSlug ? data.items.find(item=>item.productSlug===initialProductSlug)?.product : initialProduct;
    setCatalogItems(data.items);
    const slug = initialProductSlug || data.items.find(item => item.product === resolvedProduct)?.productSlug;
    setProductTerms(data.products?.find(item => item.slug === slug)?.terms);
    const firstLoad=!initialized;
    setVariant(previous=>{
     const choice=firstLoad&&initialVariant?initialVariant:previous;
     return data.items.some(item=>item.code===choice && item.product===resolvedProduct)?choice:"";
    });
    initialized=true;
    if (initialProductSlug) setProduct(data.items.find(item => item.productSlug === initialProductSlug)?.product ?? initialProduct);
    setCatalogState("ready");
   })
   .catch(() => { if (!controller.signal.aborted) setCatalogState("error"); });
  };
  refresh();
  const timer=window.setInterval(()=>{if(document.visibilityState==="visible")refresh();},30000);
  window.addEventListener("focus",refresh);
  return () => {controller.abort();window.clearInterval(timer);window.removeEventListener("focus",refresh);};
 }, [kind, initialProduct, initialProductSlug, initialVariant, liveKind, reload, step===0]);
 const productItems = catalogItems.filter(item => initialProductSlug ? item.productSlug === initialProductSlug : item.product === product);
 const [pages, setPages] = useState(1); const [days, setDays] = useState(7); const [revisions, setRevisions] = useState(0); const [theme, setTheme] = useState(""); const [referenceUrl,setReferenceUrl]=useState(""); const [taskResult,setTaskResult]=useState<{key:string;amount:number|null;error:string}|null>(null); const [service, setService] = useState("Followers");
 useEffect(() => { if (step !== previousStep.current && step > 0) progressRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); previousStep.current = step; }, [step, reduce]);
 const selectedLive = productItems.find(item => item.code === variant);
 const premiumRule = usePremiumProductRule(kind === "Aplikasi premium" ? selectedLive?.code : undefined);
 const meloRoblox = selectedLive?.robloxUsername;
 const usernameValid = !meloRoblox || /^[A-Za-z0-9_]{3,20}$/.test(target.trim());
 const gameDestinationValid = mobileLegendsDestinationValid && usernameValid && selectedLive?.purchasable !== false;
 useEffect(() => { if (kind === "Booster media sosial" && selectedLive) setSocialQuantity(selectedLive.minimum ?? selectedLive.serviceQuantity ?? 1); }, [kind, selectedLive?.code, selectedLive?.minimum, selectedLive?.serviceQuantity]);
 const taskFlow = kind === "Joki tugas";
 const taskPricing = selectedLive?.taskPricing;
 const taskUnit = taskPricing?.unit ?? "page";
 const taskCustom = taskFlow && taskUnit === "custom";
 const taskCode = selectedLive?.code;
 const taskKey = taskFlow && catalogState === "ready" && taskCode && !taskCustom &&
  Number.isInteger(pages) && pages >= 1 && pages <= (taskPricing?.maxUnits ?? 500) &&
  Number.isInteger(days) && days >= 1 && days <= 90 &&
  Number.isInteger(revisions) && revisions >= 0 && revisions <= (taskPricing?.maxRevisions ?? 20)
  ? JSON.stringify([taskCode,pages,days,revisions,selectedLive.price,taskPricing?.startingPrice,taskUnit]) : "";
 const taskQuote = taskKey && taskResult?.key === taskKey ? taskResult.amount : null;
 const taskQuoteError = taskKey && taskResult?.key === taskKey ? taskResult.error : "";
 useEffect(() => {
  if (!taskFlow || !taskCode) return;
  setPages(1); setRevisions(0); setDays(taskPricing?.standardDays ?? 7);
 }, [taskFlow,taskCode,taskPricing?.standardDays]);
 useEffect(() => {
  if (!taskKey) return;
  const controller = new AbortController();
  const timer = window.setTimeout(async () => {
    try {
      const response = await fetch(apiUrl + "/payments/task-quote", {
        method:"POST", credentials:"include", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({code:taskCode,pages,deadlineDays:days,revisions,pricingUnit:taskUnit}), signal:controller.signal,
      });
      const data = await response.json();
      if (!response.ok || !Number.isSafeInteger(data.amount) || data.amount < 1) {
        throw new Error(typeof data.message==="string" ? data.message : "Tarif belum tersedia.");
      }
      if (!controller.signal.aborted) setTaskResult({key:taskKey,amount:data.amount,error:""});
    } catch (error) {
      if (!controller.signal.aborted) setTaskResult({key:taskKey,amount:null,error:error instanceof Error ? error.message : "Tarif belum tersedia."});
    }
  },250);
  return () => { controller.abort(); window.clearTimeout(timer); };
 }, [taskKey,taskCode,pages,days,revisions,taskUnit]);
 const socialFlow = kind === "Booster media sosial";
 const socialQuantityValid = !!selectedLive && Number.isSafeInteger(socialQuantity) &&
  socialQuantity >= (selectedLive.minimum ?? selectedLive.serviceQuantity ?? 1) &&
  socialQuantity <= Math.min(selectedLive.maximum ?? selectedLive.serviceQuantity ?? 1, 10000000);
 const socialOrderValid = socialQuantityValid && socialTargetValid(target, selectedLive?.targetKind, selectedLive?.targetHosts);
 const activeProductOffers = kind ? tidyVariants(productItems.filter(item => isPromotionActive(item.promotion, now))).map(item => ({ ...item, category: kind })) : [];
 const productOffers = activeProductOffers;
 const price = kind === "Joki tugas" ? taskQuote ?? 0 : socialFlow ? selectedLive && socialQuantityValid ? Math.ceil(currentPrice(selectedLive, now) * socialQuantity / 1000) : 0 : liveKind ? selectedLive ? currentPrice(selectedLive,now) : 0 : variant.includes("100") ? 25000 : 15000;
 const orderDetails = liveKind ? selectedLive ? `${selectedLive.name} Ã‚Â· ${selectedLive.group} Ã‚Â· ${selectedLive.code}` : "" : kind === "Joki tugas" ? `${theme}, ${pages} halaman, ${days} hari, ${revisions} revisi` : kind === "Booster media sosial" ? `${service}, ${variant}` : variant;
 const start = (value: string, category: Kind = kind!, code?: string, selectedSlug?: string) => {
  const slug = selectedSlug || (code ? flashOffers.find(item=>item.code===code&&item.category===category)?.productSlug : undefined)
   || searchProducts.find(item=>item.name===value&&item.category===category)?.slug
   || (category===kind?catalogItems.find(item=>item.product===value)?.productSlug:undefined) || slugify(value);
  router.push(`/katalog/${categorySlugs[category]}/${slug}${code ? `?pilihan=${encodeURIComponent(code)}` : ""}`);
 };
 const reset = () => { if (kind) router.push(`/katalog/${categorySlugs[kind]}`); else router.push("/katalog"); };
 const categoryName = (name: string) => name;
 const browseProducts = searchProducts;
 return <div className="shop-flow">
  <motion.div className={`shop-heading${step > 0 && kind === "Top up game" && gameArtwork[product] && gameCoverArtwork[product] ? " shop-heading-game" : ""}`} {...reveal()}><div className="shop-heading-copy"><span className="shop-kicker">Katalog Anres</span>{step > 0 && kind === "Top up game" && gameArtwork[product] && gameCoverArtwork[product] ? <><div className="shop-heading-game-title"><span className="shop-heading-game-icon"><img src={gameArtwork[product]} alt=""/></span><span><h1><TextGenerateEffect as="span" words={product} duration={.3}/></h1><small>{gameDevelopers[product]}</small></span></div><p>Lengkapi pesananmu dengan mudah.</p></> : <><h1 className={step > 0 && socialFlow && socialArtwork[product] ? "social-product-title" : undefined}>{step > 0 && socialFlow && socialArtwork[product] && <span className="catalog-product-game-icon" aria-hidden="true"><img src={socialArtwork[product]} alt=""/></span>}<TextGenerateEffect key={`${step}:${kind}:${product}`} as="span" words={step ? catalogProductTitle(product, kind) || (catalogState === "ready" ? "Produk tidak tersedia" : "Memuat produk...") : kind || "Semua kebutuhan digitalmu."} duration={.3}/></h1><p>{step ? "Lengkapi pesananmu dengan mudah." : "Pilih layanan, temukan produk, dan lanjutkan harimu."}</p></>}</div>{step > 0 && kind === "Top up game" && gameArtwork[product] && gameCoverArtwork[product] && <span className="shop-heading-game-art" aria-hidden="true"><img src={gameCoverArtwork[product]} alt=""/></span>}{step > 0 ? <div className="shop-heading-actions">{kind && <ShareProductLink categorySlug={categorySlugs[kind]} productSlug={initialProductSlug || slugify(product || initialProduct)} productName={product || initialProduct || "produk ini"}/>}<button className="shop-back" onClick={() => step === 1 ? reset() : setStep(step - 1)}><ArrowLeft size={16}/>Kembali</button></div> : <form className="shop-hero-search" role="search" onSubmit={event=>{event.preventDefault();scrollToResults();}}><SearchField aria-label="Cari produk" placeholder="Cari game atau layanan" value={query} onChange={event=>setQuery(event.target.value)}><SearchSubmit label="Cari produk"/></SearchField></form>}</motion.div>
  {step === 0 && !kind && !query.trim() && <CatalogOverview/>}
  {step === 0 && <div id="catalog-browse" tabIndex={-1}><CatalogBrowse offers={flashOffers} products={browseProducts} initialCategory={kind || "Semua"} query={query} state={searchState} retry={()=>setReload(value=>value+1)} onSelect={(name,category,code)=>start(name,category,code)} now={now}/></div>}
  {step > 0 && kind && <div className={`order-layout${(gameFlow ? step === 3 : step === 2) ? " order-layout-checkout" : ""}`}><div className="order-main"><nav ref={progressRef} className="order-progress" aria-label="Tahap pesanan">{(gameFlow ? ["Pilih nominal", "Data game", "Checkout & pembayaran"] : (taskCustom ? ["Detail pesanan", "Penawaran via CS"] : ["Detail pesanan", "Checkout & pembayaran"])).map((label, i) => <span key={label} aria-current={step === i + 1 ? "step" : undefined} className={step === i + 1 ? "active" : step > i + 1 ? "done" : ""}><b>{i + 1}</b>{label}</span>)}</nav>
  <motion.div key={step} initial={{opacity:0,y:12,filter:"blur(5px)"}} animate={{opacity:1,y:0,filter:"blur(0px)"}} transition={{duration:reduce?0:.3}}>{step === 1 && !gameFlow && <>{productOffers.length > 0 && <FlashSale offers={productOffers} state="ready" now={now} selectedCode={variant} onSelect={(_name,_category,code) => { if (!code) return; setVariant(code); window.requestAnimationFrame(() => { const list = document.getElementById("variant-heading"); list?.focus({preventScroll:true}); list?.scrollIntoView({behavior:reduce ? "auto" : "smooth",block:"start"}); }); }}/>}<div className="order-card"><h2><TextGenerateEffect as="span" words="Detail pesanan" duration={.22}/></h2><p>Isi informasi berikut untuk {product}.</p>
   {kind === "Aplikasi premium" && productItems.length > 0 && <StreamingProductNotes slug={productItems[0]!.productSlug}/>}
   {kind === "Aplikasi premium" && <><label htmlFor="premium-detail-email">Email untuk menerima data aplikasi<Input id="premium-detail-email" type="email" autoComplete="email" required maxLength={254} value={checkoutEmail} readOnly={!!accountEmail} disabled={emailLoading} onChange={event=>setCustomerEmail(event.target.value)} placeholder="nama@email.com" aria-describedby="premium-detail-email-note"/></label><p id="premium-detail-email-note" className="field-note">{accountEmail ? "Email akun ini akan menerima data aplikasi dan kode verifikasi." : "Pastikan email aktif dan dapat menerima data pesanan."}</p></>}{liveKind && <>{kind !== "Aplikasi premium" && !socialFlow && !taskFlow && <label>Nomor tujuan / ID pelanggan<Input maxLength={200} value={target} onChange={e => setTarget(e.target.value)} placeholder="Masukkan nomor tujuan"/></label>}{selectedLive?.fulfillmentMode === "manual" && !taskFlow && <p className="catalog-manual-note">Pesanan dikerjakan tim Anres setelah pembayaran terverifikasi. Detail pengerjaan dikoordinasikan melalui kontak pesanan; jangan masukkan kata sandi.</p>}{socialFlow ? <SocialOrderFields items={productItems} selected={selectedLive} target={target} quantity={socialQuantity}
     onSelect={code => {
       setVariant(code);
       const service = productItems.find(item => item.code === code);
       setSocialQuantity(service?.minimum ?? service?.serviceQuantity ?? 0);
     }} onTarget={setTarget} onQuantity={setSocialQuantity} state={catalogState} onRetry={()=>setReload(value=>value+1)} now={now}/>
     : <CatalogVariants items={productItems} selected={variant} onSelect={setVariant} state={catalogState} onRetry={()=>setReload(value=>value+1)} now={now}/>}</>}{taskFlow && selectedLive && catalogState === "ready" &&
     <TaskOrderFields key={selectedLive.code} item={selectedLive} quantity={pages} days={days} revisions={revisions}
       brief={theme} reference={referenceUrl} quote={taskQuote} quoteError={taskQuoteError} signedIn={!!accountEmail} sessionLoading={emailLoading}
       onQuantity={setPages} onDays={setDays} onRevisions={setRevisions} onBrief={setTheme} onReference={setReferenceUrl}
       onCheckout={()=>{setTarget(theme.trim().replace(/\s+/g," ").slice(0,200));setStep(2);}} />}
   {kind === "Aplikasi premium" && <label htmlFor="premium-detail-whatsapp">Nomor WhatsApp (Opsional)<Input id="premium-detail-whatsapp" type="tel" autoComplete="tel" maxLength={16} value={contact} onChange={event=>setContact(event.target.value)} placeholder="081234567890"/></label>}
   {kind !== "Aplikasi premium" && !taskFlow && <label>Nomor WhatsApp atau email<Input value={contact} onChange={e => setContact(e.target.value)} placeholder="Untuk informasi pesanan"/></label>}{socialFlow && socialQuantityValid && <div className="social-mobile-total"><span>Total harga</span><strong>{money(price)}</strong></div>}{socialFlow && price > 100000000 && <p role="status">Total melebihi batas checkout. Kurangi jumlah pesanan.</p>}{kind !== "Aplikasi premium" && !taskFlow && <Button variant="outline" className="order-cart-add" disabled={ (!target.trim() || !contact.trim()) || (socialFlow && (!socialOrderValid || price > 100000000)) || (liveKind ? catalogState !== "ready" || !selectedLive : !variant)} onClick={async () => { try { await initCart(); const details = orderDetails; const items = readCart(); items.push({ id: crypto.randomUUID(), product, category: kind, details, source: sourceFor(kind), serviceQuantity: kind === "Booster media sosial" ? socialQuantity : selectedLive?.serviceQuantity, code: selectedLive?.code, target, contact, price, quantity: 1 }); await writeCart(items); window.dispatchEvent(new Event("anres-cart-open")); } catch (error) { window.alert(error instanceof Error ? error.message : "Keranjang tidak dapat disimpan. Coba lagi."); } }}><ShoppingCart size={17}/>Tambah ke keranjang</Button>}{!taskFlow && <Button className="order-primary" disabled={(kind === "Aplikasi premium" && (emailLoading || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(checkoutEmail.trim()) || !!contact.trim() && !/^\+?[0-9]{8,15}$/.test(contact.trim()))) || (kind !== "Aplikasi premium" && (!target.trim() || !contact.trim())) || (socialFlow && (!socialOrderValid || price > 100000000)) || (liveKind ? catalogState !== "ready" || !selectedLive : !variant)} onClick={() => setStep(2)}>Lanjut ke checkout<ArrowRight size={17}/></Button>}</div></>}
  {gameFlow && step === 1 && <>{productOffers.length > 0 && <FlashSale offers={productOffers} state="ready" now={now} selectedCode={variant} onSelect={(_name,_category,code) => { if (!code) return; setVariant(code); window.requestAnimationFrame(() => { const list = document.getElementById("variant-heading"); list?.focus({preventScroll:true}); list?.scrollIntoView({behavior:reduce ? "auto" : "smooth",block:"start"}); }); }}/>}<div className="order-card"><CatalogVariants items={productItems} selected={variant} onSelect={setVariant} onSelected={()=>document.getElementById("game-variant-continue")?.scrollIntoView({behavior:reduce ? "auto" : "smooth",block:"center"})} state={catalogState} onRetry={()=>setReload(value=>value+1)} now={now}/><Button id="game-variant-continue" className="order-primary" disabled={catalogState !== "ready" || !selectedLive || selectedLive.purchasable === false} onClick={() => setStep(2)}>Lanjut isi data<ArrowRight size={17}/></Button></div></>}
  {gameFlow && step === 2 && <div className="order-card"><h2>Isi data game</h2><p>Masukkan tujuan dan kontak untuk pesanan {product}.</p>{meloRoblox ? <>
    <label htmlFor="roblox-username">Username Roblox (Wajib)</label>
    <Input id="roblox-username" name="robloxUsername" value={target} onChange={e=>setTarget(e.target.value)}
      aria-describedby="roblox-username-help" autoCapitalize="none" autoComplete="off" spellCheck={false} required maxLength={20} />
    <p id="roblox-username-help" className="catalog-destination-hint">Gunakan username akun penerima, dengan 3?20 huruf, angka, atau garis bawah. Pilihan akun {meloRoblox}.</p>
   </> : <label>{product === "Roblox" ? "Email / nomor WhatsApp" : "ID pemain"}<Input value={target} maxLength={200} inputMode={product === "Mobile Legends" ? "numeric" : undefined} onChange={e=>setTarget(e.target.value)} placeholder={product === "Roblox" ? "Masukkan email atau nomor WhatsApp" : "Masukkan ID pemain"}/></label>}{product !== "Roblox" && <label>ID server / zone {product === "Mobile Legends" ? "(wajib)" : "(Opsional)"}<Input value={targetZone} maxLength={100} inputMode={product === "Mobile Legends" ? "numeric" : undefined} onChange={e=>setTargetZone(product === "Mobile Legends" ? e.target.value : e.target.value.replace(/[^A-Za-z0-9_-]/g,""))} placeholder="Contoh: 1234"/></label>}{product === "Mobile Legends" && <p className="catalog-destination-hint">Masukkan ID pemain dan server / zone di kolom terpisah, hanya angka tanpa tanda kurung.{(target.trim() || targetZone.trim()) && !mobileLegendsDestinationValid && <strong role="status"> Periksa kembali kedua kolom sebelum melanjutkan.</strong>}</p>}<label>{accountEmail ? "Email akun" : "Email (Wajib)"}<Input type="email" autoComplete="email" maxLength={254} value={checkoutEmail} readOnly={!!accountEmail} required disabled={emailLoading} onChange={e=>setCustomerEmail(e.target.value)} placeholder="nama@email.com"/></label><label>Nomor WhatsApp (Opsional)<Input type="tel" autoComplete="tel" value={contact} onChange={e=>setContact(e.target.value)} placeholder="081234567890"/></label><Button variant="outline" className="order-cart-add" disabled={!target.trim() || !gameDestinationValid || (emailLoading || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(checkoutEmail.trim())) || (!!contact.trim() && !/^\+?[0-9]{8,15}$/.test(contact.trim())) || catalogState !== "ready" || !selectedLive} onClick={async () => { try { await initCart(); const items = readCart(); items.push({ id: crypto.randomUUID(), product, category: kind, details: orderDetails, source: "game", code: selectedLive?.code, targetZone: meloRoblox ? "" : targetZone, target, contact, price, quantity: 1 }); await writeCart(items); window.dispatchEvent(new Event("anres-cart-open")); } catch (error) { window.alert(error instanceof Error ? error.message : "Keranjang tidak dapat disimpan. Coba lagi."); } }}><ShoppingCart size={17}/>Tambah ke keranjang</Button><Button className="order-primary" disabled={!target.trim() || !gameDestinationValid || (emailLoading || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(checkoutEmail.trim())) || (!!contact.trim() && !/^\+?[0-9]{8,15}$/.test(contact.trim())) || catalogState !== "ready" || !selectedLive} onClick={()=>setStep(3)}>Lanjut ke checkout<ArrowRight size={17}/></Button></div>}
  {(gameFlow ? step === 3 : step === 2) && <div className="order-card"><h2><TextGenerateEffect as="span" words="Checkout & pembayaran" duration={.22}/></h2><p>{kind === "Aplikasi premium" ? "Pesanan ini dibayar melalui QRIS." : "Pilih metode pembayaran untuk melanjutkan pesanan."}</p>{kind === "Aplikasi premium" && selectedLive ? <PremiumCheckout key={selectedLive.code} code={selectedLive.code} amount={price} productRule={premiumRule} checkoutContact={{email:checkoutEmail,phone:contact,emailLoading}}/> : liveKind && selectedLive && (!gameFlow || gameDestinationValid) && (!taskFlow || taskQuote !== null && !taskCustom) && (!socialFlow || socialOrderValid && price <= 100000000) ? <PaymentCheckout source={sourceFor(kind)} code={selectedLive.code} task={taskFlow && taskUnit!=="custom"?{pricing_unit:taskUnit,pages,deadline_days:days,revisions,instructions:theme,reference_url:referenceUrl}:undefined} serviceQuantity={kind === "Booster media sosial" ? socialQuantity : selectedLive.serviceQuantity} target={target} targetZone={gameFlow && !meloRoblox ? targetZone : ""} amount={price} contact={contact} customer={gameFlow ? {email:checkoutEmail, phone:contact} : undefined}/> : <p role="alert">Produk tidak tersedia. Kembali dan pilih ulang produk dari katalog.</p>}</div>}
  </motion.div></div>
  <motion.aside className="order-sidebar" aria-labelledby="order-summary-label" {...reveal(.08)}>
    <div className="order-summary"><span id="order-summary-label">Ringkasan pesanan</span><h3>{product}</h3><p>{categoryName(kind)}</p><dl className="order-summary-details">{selectedLive&&<div><dt>Pilihan</dt><dd>{kind === "Aplikasi premium" && selectedLive.section !== "Pilihan akses" ? `${selectedLive.section} / ${selectedLive.displayName}` : selectedLive.displayName}</dd></div>}{socialFlow&&socialQuantityValid&&<div><dt>Jumlah</dt><dd>{socialQuantity.toLocaleString("id-ID")} item</dd></div>}{kind !== "Aplikasi premium"&&!taskFlow&&target&&<div><dt>{meloRoblox ? "Username Roblox" : gameFlow ? "ID pemain" : "Tujuan / detail"}</dt><dd>{target}</dd></div>}{gameFlow&&!meloRoblox&&targetZone&&<div><dt>Server / zone</dt><dd>{targetZone}</dd></div>}{(gameFlow||kind === "Aplikasi premium")&&checkoutEmail&&<div><dt>Email</dt><dd>{checkoutEmail}</dd></div>}{contact&&<div><dt>Kontak</dt><dd>{contact}</dd></div>}{taskFlow&&selectedLive&&<>{taskUnit!=="custom"&&<div><dt>Jumlah</dt><dd>{pages} {taskUnitNames[taskUnit]}</dd></div>}<div><dt>Tenggat</dt><dd>{days} hari</dd></div>{!taskCustom&&revisions>0&&<div><dt>Revisi tambahan</dt><dd>{revisions}</dd></div>}</>}</dl><hr/><div><span>{step === (gameFlow ? 3 : 2) ? "Subtotal sebelum voucher" : socialFlow ? "Total harga" : kind === "Aplikasi premium"?"Total pembayaran":"Subtotal produk"}</span><strong aria-live={socialFlow ? "polite" : undefined}>{taskCustom ? "Penawaran CS" : (taskFlow && taskQuote === null || socialFlow && !socialQuantityValid) ? "\u2014" : money(price)}</strong></div>{selectedLive && isPromotionActive(selectedLive.promotion,now) && <FlashSaleInfo variant="summary" promotion={selectedLive.promotion!} now={now}/>}<small>{kind === "Aplikasi premium" ? "Periksa kembali pilihan dan email sebelum melanjutkan." : "Periksa kembali pilihan dan tujuan sebelum melanjutkan."}</small></div>
  <ProductTerms key={selectedLive?.code || product} category={sourceFor(kind)} terms={productTerms} variant={selectedLive?.displayName} description={selectedLive?.description || (productItems.length === 1 ? productItems[0]?.description : undefined)} premium={kind === "Aplikasi premium" ? premiumRule : undefined}/>
  </motion.aside></div>}
  {step > 0 && kind && <ProductReviews category={reviewCategories[kind]} productSlug={initialProductSlug || slugify(product || initialProduct)} productName={product || initialProduct} enabled={catalogState === "ready" && productItems.length > 0}/>}
 </div>;
}



