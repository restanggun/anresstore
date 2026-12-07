"use client";
import { AdminDrawer } from "./admin-drawer";
import { SearchField } from "@anres/ui";
import { AdminInput, AdminTextarea } from "./form-controls";

import { CustomSelect } from "./custom-select";
import { TaskPricingEditor } from "./task-pricing-editor";
import { AssistantVariantPanel } from "./assistant-variant-panel";
import { PremiumRulesEditor } from "./premium-rules-editor";
import { ProductTermsEditor } from "./product-terms-editor";

import { useEffect, useRef, useState } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import { RefreshCw, ArrowLeft, ArrowRight, X, Boxes, Package, Pencil, Eye, EyeOff, ChevronLeft, ChevronRight, Trash2, Sparkles } from "lucide-react";

import { adminRequest, rupiah } from "./workspace-api";

type Variant={deleted_at?:string|null;id:string;provider:string;provider_code:string;category:string;product:string;product_slug:string;section?:string|null;name:string;price:number;cost_price?:number|null;description:string;active:boolean;fulfillment_mode?:"manual"|"vipayment";supplier_code?:string;service_quantity?:number;sourcePrice?:number;managed:boolean;provider_catalog_selected?:boolean};

const providerNames = { vipayment: "VIPayment", pusatpanelsmm: "Pusat Panel SMM", melo: "Melo H2H", digiflazz: "Digiflazz" };
type Provider = keyof typeof providerNames;
type SourceItem={code:string;category:string;type?:string;section?:string;product:string;productSlug:string;name:string;price:number;description:string;provider?:Provider;providerCost?:number;defaultPublished?:boolean;minimum?:number;maximum?:number;requiresManualReview?:boolean;serviceQuantity?:number};

type ProviderOption = { provider: Provider; configured: boolean };
type Management={catalogProvider?:Provider;providers?:ProviderOption[];addProviders?:Array<ProviderOption & {categories:string[]}>;items:SourceItem[];managed:Variant[];providerAvailable:boolean;published:boolean;canWrite:boolean};

const blank=(category:string):Variant=>({id:"",provider:"manual",provider_code:"",category,product:"",product_slug:"",section:"",name:"",price:0,cost_price:null,description:"",active:false,managed:false,fulfillment_mode:"manual",service_quantity:1});

const localTime=(s:string)=>{const d=new Date(s);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};

const providerCategoryLabel = (item?: SourceItem) => (item?.category === "social" ? item.section : item?.type)?.trim().replace(/\s+/g, " ") || "Tidak diketahui";

function skuCategory(code: string) {
  const sku = code.trim().toUpperCase();
  const prefix = sku.split(/\d/, 1)[0]?.replace(/[\s._-]+$/, "");
  return prefix || sku;
}

export function ProductWorkspace(){

 const [category,setCategory]=useState("game"),[parent,setParent]=useState(""),[search,setSearch]=useState(""),[status,setStatus]=useState("all"),[page,setPage]=useState(0),[draft,setDraft]=useState<Variant|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[formMessage,setFormMessage]=useState(""),[picked,setPicked]=useState<string[]>([]),[mappingTarget,setMappingTarget]=useState(""),[confirmRemove,setConfirmRemove]=useState(false);

 const [assistantOpen,setAssistantOpen]=useState(false);
 const [promotion,setPromotion]=useState({sale_price:0,starts_at:"",ends_at:"",active:false});

 const [providerOpen,setProviderOpen]=useState(false),[providerSearch,setProviderSearch]=useState(""),[providerLimit,setProviderLimit]=useState(30);
 const [provider, setProvider] = useState<Provider>("vipayment");
 const [providerCategory, setProviderCategory] = useState("");
 const [catalogSkuCategory, setCatalogSkuCategory] = useState("");
 const providerDialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(providerOpen&&!providerDialog.current?.open)providerDialog.current?.showModal();if(!providerOpen&&providerDialog.current?.open)providerDialog.current.close();},[providerOpen]);
 const dialog=useRef<HTMLDialogElement>(null),client=useQueryClient();

 const query=useQuery({queryKey:["product-management",category],queryFn:()=>adminRequest(`product-management/${category}`) as Promise<Management>,refetchInterval:30000});

 const promos=useQuery({queryKey:["product-promotions",category],queryFn:()=>adminRequest(`promotions/${category}`),enabled:!!draft});

 const providerOptions = query.data?.addProviders ?? query.data?.providers?.map(option => ({ ...option, categories: [category] })) ?? [];
 const providerQuery = useQuery<{items:SourceItem[]}>({
   queryKey: ["product-provider-catalog", category, provider],
   queryFn: () => adminRequest(`product-management/${category}/providers/${provider}`),
   enabled: providerOpen,
 });
 const providerName = providerNames[provider];
 const providerItems = providerQuery.data?.items ?? [];
 const source=new Map([...(query.data?.items ?? []), ...providerItems].map(i=>[i.code,i]));
 const providerCategories = new Map<string, string>();
 const providerSearchTerm = providerSearch.trim().toLowerCase();
 for (const item of providerItems) {
   const label = providerCategoryLabel(item);
   const value = label.toLowerCase();
   if (!providerCategories.has(value)) providerCategories.set(value, label);
 }
 const filteredProviderItems = providerOpen ? providerItems.filter(item =>
   (!providerCategory || providerCategoryLabel(item).toLowerCase() === providerCategory)
   && [item.product, item.name, item.code].join(" ").toLowerCase().includes(providerSearchTerm)
 ) : [];
 const providerCategoryOptions = [...providerCategories].sort(([, a], [, b]) => a.localeCompare(b, "id"));

 const variants=new Map<string,Variant>();

 for(const item of (query.data?.items || []).filter(i=>i.defaultPublished!==false)) {
   const supplier = item.provider ?? "vipayment";
   variants.set(`${supplier}:${item.code}`,{...blank(category),id:"",provider:supplier,provider_code:item.code,product:item.product,product_slug:item.productSlug,name:item.name,price:item.price,description:item.description,active:true,sourcePrice:item.price,cost_price:item.providerCost ?? null,managed:false,fulfillment_mode:"vipayment",service_quantity:item.serviceQuantity ?? 1});
 }

 for(const item of query.data?.managed || [])variants.set(`${item.provider}:${item.provider_code}`,{...item,price:Number(item.price),sourcePrice:source.get(item.supplier_code||item.provider_code)?.price,cost_price:item.cost_price ?? source.get(item.supplier_code||item.provider_code)?.providerCost ?? null,managed:true});

 const rows=[...variants.values()].filter(r=>!r.deleted_at);
 const parentRows = parent ? rows.filter(row => row.product_slug === parent) : rows;
 const skuCategories = category === "game"
   ? [...new Set(parentRows.map(row => skuCategory(row.provider_code)).filter(Boolean))]
       .sort((a, b) => a.localeCompare(b, "id", { numeric: true }))
   : [];
 const selectedSkuCategory = skuCategories.includes(catalogSkuCategory) ? catalogSkuCategory : "";
 const hiddenCount=rows.filter(r=>!r.active).length;
 const needsCatalogSelection = (row: Variant) => row.category === "social"
   && (row.provider === "vipayment" || row.provider === "pusatpanelsmm")
   && row.provider !== query.data?.catalogProvider && !row.provider_catalog_selected;

 const parents=[...new Set(rows.map(r=>r.product_slug))].map(slug=>{const items=rows.filter(r=>r.product_slug===slug);return {slug,name:items[0]!.product,count:items.length,active:items.filter(i=>i.active).length,min:Math.min(...items.map(i=>i.price))};}).sort((a,b)=>a.name.localeCompare(b.name));

 const selectedParent=parents.find(p=>p.slug===parent);

 const filtered=parentRows.filter(r=>(!selectedSkuCategory||skuCategory(r.provider_code)===selectedSkuCategory)&&(status==="all"|| (status==="active"?r.active:status==="inactive"?!r.active:r.managed))&&[r.name,r.product,r.provider_code,r.product_slug].join(" ").toLowerCase().includes(search.toLowerCase()));

 const visible=filtered.slice(page*25,(page+1)*25);
 useEffect(()=>{setPage(previous=>Math.min(previous,Math.max(0,Math.ceil(filtered.length/25)-1)));},[filtered.length]);

 const key=(r:Variant)=>`${r.provider}:${r.provider_code}`;

 const selectedRows=rows.filter(r=>picked.includes(key(r)));
 const canActivate=!!query.data?.canWrite&&!busy&&selectedRows.length>0&&selectedRows.every(row=>row.provider!=="digiflazz")&&(selectedRows.length>1||!selectedRows[0]!.active);
 const canHide=!!query.data?.canWrite&&!busy&&selectedRows.length>0&&(selectedRows.length>1||selectedRows[0]!.active);

 useEffect(()=>{setPage(0);setPicked([]);setMappingTarget("");},[parent,search,status,category,selectedSkuCategory]);

 useEffect(()=>{if(draft&&!dialog.current?.open)dialog.current?.showModal();if(!draft&&dialog.current?.open)dialog.current.close();},[draft]);

 const itemCode=draft?((draft.provider==="vipayment" && category!=="social")||draft.provider==="melo"?draft.provider_code:`managed.${draft.id}`):"";

 const savedPromo=promos.data?.rows?.find((promo:{item_code:string})=>promo.item_code===itemCode);
 const now=Date.now();
 const activePromoPrice=savedPromo?.active&&Date.parse(savedPromo.starts_at)<=now&&now<Date.parse(savedPromo.ends_at)?Number(savedPromo.sale_price):undefined;

 useEffect(()=>{setPromotion(savedPromo?{sale_price:Number(savedPromo.sale_price),starts_at:localTime(savedPromo.starts_at),ends_at:localTime(savedPromo.ends_at),active:savedPromo.active}:{sale_price:0,starts_at:"",ends_at:"",active:false});},[itemCode,savedPromo]);

 const invalidate=async()=>{await Promise.all([client.invalidateQueries({queryKey:["product-management"]}),client.invalidateQueries({queryKey:["product-promotions"]}),client.invalidateQueries({queryKey:["admin-catalog"]})]);};

 function selectParent(slug: string, nextStatus = "all") {
   if (slug !== parent) setCatalogSkuCategory("");
   setParent(slug);
   setStatus(nextStatus);
 }

 function open(row?:Variant){setAssistantOpen(false);setConfirmRemove(false);setDraft(row?{...row}:{...blank(category),id:crypto.randomUUID(),product:selectedParent?.name || "",product_slug:parent});setFormMessage("");}

 function changeCategory(next: string) {
   setCategory(next);
   setCatalogSkuCategory("");
   setStatus("all");
   setParent("");
   setSearch("");
   setMessage("");
 }

 function addProduct(option: string) {
   if (option === "manual") { open(); return; }
   const selected = providerOptions.find(item => item.provider === option && item.configured);
   if (!selected) return;
   if (!selected.categories.includes(category)) changeCategory(selected.categories[0]!);
   setProvider(selected.provider);
   setProviderSearch("");
   setProviderCategory("");
   setProviderLimit(30);
   setProviderOpen(true);
 }

 function importVariant(item: SourceItem) {
   setProviderOpen(false);
   const isSocial = category === "social";
   const quantity = isSocial ? Math.min(item.maximum ?? 1000, Math.max(item.minimum ?? 1, 1000)) : item.serviceQuantity ?? 1;
   const sku = isSocial ? `${item.code}-${quantity}` : item.code;
   const existing = variants.get(`${provider}:${sku}`) ?? variants.get(`${provider}:${item.code}`);
   if (existing) {
     open({ ...existing, provider_catalog_selected: isSocial || existing.provider_catalog_selected });
     return;
   }
   const scalePrice = (price: number) => isSocial ? Math.max(1, Math.ceil(price * quantity / 1000)) : price;
   open({ ...blank(category), id: crypto.randomUUID(), provider, provider_code: sku, supplier_code: item.code,
     fulfillment_mode: item.requiresManualReview ? "manual" : "vipayment", service_quantity: quantity,
     product: item.product, product_slug: item.productSlug, name: item.name, description: item.description,
     sourcePrice: item.price, price: scalePrice(item.price), cost_price: item.providerCost == null ? null : scalePrice(item.providerCost),
     provider_catalog_selected: isSocial });
 }

 async function remove(){if(!draft)return;setBusy(true);setFormMessage("");try{await adminRequest("products/remove","POST",{...draft,id:draft.id||crypto.randomUUID()});await invalidate();setDraft(null);setPicked([]);setMessage("Varian dihapus dari katalog dan tidak tersedia untuk checkout baru.");}catch(e){setFormMessage((e as Error).message);await invalidate();}finally{setBusy(false);}}

 async function save(){if(!draft)return;setBusy(true);setFormMessage("");try{const result=await adminRequest("products","POST",{...draft,id:draft.id||crypto.randomUUID(),price:Number(draft.price)});await invalidate();setDraft(null);setMessage(draft.provider==="digiflazz"?"Draf Digiflazz disimpan.":result.published&&needsCatalogSelection(draft)?"Varian disimpan. Aktifkan publikasinya untuk menayangkannya di website.":result.published?"Varian disimpan. Perubahan tersedia di katalog dan checkout web.":"Varian disimpan. Publikasi katalog admin belum diaktifkan pada server.");}catch(e){setFormMessage((e as Error).message);}finally{setBusy(false);}}

 async function bulk(active:boolean, targetSlug?:string){const items=selectedRows;if(!items.length||busy||!query.data?.canWrite)return;setBusy(true);setMessage("");let saved=0;try{for(const r of items){await adminRequest("products","POST",{...r,id:r.id||crypto.randomUUID(),active:targetSlug?r.active:active,...(active&&!targetSlug&&needsCatalogSelection(r)?{provider_catalog_selected:true}:{}),...(targetSlug?{product_slug:targetSlug,product:parents.find(p=>p.slug===targetSlug)!.name}:{})});saved++;setPicked(previous=>previous.filter(value=>value!==key(r)));}setMessage(targetSlug?`${saved} varian dipindahkan ke produk ${parents.find(p=>p.slug===targetSlug)!.name}.`:`${saved} varian ${active?"diaktifkan":"disembunyikan"}.`);setPicked([]);}catch(e){setMessage(`${saved} dari ${items.length} varian berhasil diperbarui. ${(e as Error).message}`);}finally{await invalidate();setBusy(false);}}

 async function savePromo(){if(!draft)return;setBusy(true);setFormMessage("");try{await adminRequest("promotions","POST",{category,item_code:itemCode,...promotion,sale_price:Number(promotion.sale_price),starts_at:new Date(promotion.starts_at).toISOString(),ends_at:new Date(promotion.ends_at).toISOString()});await invalidate();setFormMessage("Jadwal promo berhasil disimpan.");}catch(e){setFormMessage((e as Error).message);}finally{setBusy(false);}}

 return <div className="product-workspace"><div className="workspace-heading"><div><h1>Katalog & harga</h1><p>Petakan produk, kelola setiap varian, dan atur harga untuk website.</p></div><div className="heading-actions"><button className="square-button" aria-label="Perbarui katalog" disabled={query.isFetching} onClick={()=>void query.refetch()}><RefreshCw size={16}/></button><select aria-label="Tambah produk" value="" disabled={busy||!query.data?.canWrite}
    onChange={event=>addProduct(event.target.value)}>
    <option value="" disabled>Tambah produk</option>
    <option value="manual">Tambah varian manual</option>
    {providerOptions.map(option=><option key={option.provider} value={option.provider} disabled={!option.configured}>{providerNames[option.provider]}{!option.configured?" (belum dikonfigurasi)":""}</option>)}
  </select></div></div>

  <div className="catalog-category-tabs" role="group" aria-label="Kategori produk">{([["game","Top up game"],["prepaid","PPOB & pulsa"],["apps","App premium"],["social","Sosmed"],["tasks","Joki tugas"]] as const).map(([id,label])=><button key={id} aria-pressed={category===id} onClick={()=>changeCategory(id)}>{label}</button>)}</div>

  {query.data&&<div className="catalog-summary"><span><strong>{parents.length}</strong> produk induk</span><span><strong>{rows.length}</strong> varian</span><span><i className="green-dot"/><strong>{rows.filter(r=>r.active).length}</strong> aktif</span><span><strong>{hiddenCount}</strong> disembunyikan</span><span className={query.data.published?"publishing-state":"publishing-state unpublished"}>{query.data.published?"Terhubung ke katalog web":"Publikasi belum aktif"}</span></div>}

  {message&&<p className="workspace-feedback" role="status">{message}</p>}

  {query.error?<div className="workspace-error" role="alert">{query.error.message}<button onClick={()=>void query.refetch()}>Coba lagi</button></div>:query.isPending?<div className="commerce-panel table-loading" role="status">Memuat produk dan seluruh varian…</div>:<div className="catalog-layout"><aside className="catalog-parents" aria-label="Produk induk"><div className="catalog-parent-heading"><h2>Produk induk</h2><span>{parents.length}</span></div><button className={!parent&&status!=="inactive"?"selected":""} onClick={()=>selectParent("")}><span className="parent-icon"><Boxes size={17}/></span><span><strong>Semua produk</strong><small>Seluruh varian kategori</small></span><b>{rows.length}</b></button><button className={!parent&&status==="inactive"?"selected":""} aria-current={!parent&&status==="inactive"?"page":undefined} onClick={()=>{selectParent("", "inactive");setSearch("");}}><span className="parent-icon"><EyeOff size={16}/></span><span><strong>Disembunyikan</strong><small>Subproduk nonaktif</small></span><b>{hiddenCount}</b></button>{parents.map(p=><button key={p.slug} className={parent===p.slug?"selected":""} onClick={()=>selectParent(p.slug)}><span className="parent-icon"><Package size={16}/></span><span><strong>{p.name}</strong><small>{p.active} aktif · {p.count} varian</small></span><ChevronRight size={14}/></button>)}</aside><section className="commerce-panel catalog-variants"><div className="panel-title"><div><h2>{selectedParent?.name || (status==="inactive"?"Item disembunyikan":"Semua varian")}</h2><p>{selectedParent?`/${selectedParent.slug} · mulai ${rupiah(selectedParent.min)}`:status==="inactive"?"Subproduk nonaktif yang tersimpan. Pilih item untuk menampilkannya kembali.":"Pilih produk induk untuk melihat dan mengelola subproduknya."}</p></div><span className="subtle-text">{filtered.length} varian</span></div>{!query.data?.providerAvailable&&<p className="workspace-feedback" role="status">Katalog provider sedang tidak tersedia. Varian tersimpan tetap dapat dikelola.</p>}{selectedParent&&<ProductTermsEditor key={`${category}/${selectedParent.slug}`} category={category} slug={selectedParent.slug} canWrite={!!query.data?.canWrite}/>}<search className="order-toolbar" aria-label="Filter varian katalog">
    <SearchField aria-label="Cari seluruh varian" placeholder="Cari nama varian, SKU, atau produk" value={search} onChange={e=>setSearch(e.target.value)}/>
    {category === "game" && (
      <CustomSelect aria-label="Kategori SKU" value={selectedSkuCategory} onChange={event => setCatalogSkuCategory(event.target.value)}>
        <option value="">Semua kategori SKU</option>
        {skuCategories.map(sku => <option key={sku} value={sku}>{sku}</option>)}
      </CustomSelect>
    )}
    <CustomSelect aria-label="Status varian" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">Semua status</option><option value="active">Aktif</option><option value="inactive">Disembunyikan</option><option value="managed">Sudah diatur admin</option></CustomSelect>
  </search>{picked.length>0&&<div className="bulk-toolbar"><strong>{picked.length} varian dipilih</strong><button disabled={!canActivate} onClick={()=>void bulk(true)}><Eye size={14}/>Tampilkan</button><button disabled={!canHide} onClick={()=>void bulk(false)}><EyeOff size={14}/>Sembunyikan</button><CustomSelect aria-label="Produk induk tujuan pemetaan" disabled={busy} value={mappingTarget} onChange={e=>setMappingTarget(e.target.value)}><option value="">Pindahkan ke produk?</option>{parents.map(p=><option key={p.slug} value={p.slug}>{p.name}</option>)}</CustomSelect><button disabled={busy||!mappingTarget} onClick={()=>void bulk(true,mappingTarget)}>Pindahkan</button><button disabled={busy} onClick={()=>setPicked([])}>Batal</button></div>}<div className="commerce-table-wrap"><table className="commerce-table product-table"><thead><tr><th scope="col"><AdminInput type="checkbox" aria-label="Pilih semua varian pada halaman" disabled={!query.data?.canWrite||busy||!visible.length} checked={!!visible.length&&visible.every(r=>picked.includes(key(r)))} onChange={e=>setPicked(e.target.checked?[...new Set([...picked,...visible.map(key)])]:picked.filter(k=>!visible.some(r=>key(r)===k)))}/></th><th scope="col">Varian / SKU</th><th scope="col" className="numeric">Harga jual</th><th scope="col" className="numeric">Harga modal</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Edit</span></th></tr></thead><tbody>{visible.map(r=><tr key={key(r)}><td><AdminInput type="checkbox" aria-label={`Pilih ${r.name}`} disabled={!query.data?.canWrite||busy} checked={picked.includes(key(r))} onChange={e=>setPicked(e.target.checked?[...picked,key(r)]:picked.filter(k=>k!==key(r)))}/></td><td><button className="variant-name" onClick={()=>open(r)}>{r.name}</button><small>{r.provider} · {r.provider_code}</small>{!parent&&<small>{r.product}</small>}</td><td className="numeric"><strong>{rupiah(r.price)}</strong><small>{r.managed?"Harga admin":"Harga katalog"}</small></td><td className="numeric">{r.cost_price==null?<small>Belum diisi</small>:<strong>{rupiah(Number(r.cost_price))}</strong>}</td><td><span className={`order-status ${r.active?"status-completed":"status-expired"}`}><i/>{r.active?(needsCatalogSelection(r)?"Belum ditayangkan":r.provider==="vipayment"&&!source.has(r.supplier_code||r.provider_code)?"Provider tidak tersedia":"Aktif"):"Nonaktif"}</span></td><td><button className="square-button" aria-label={`Kelola varian ${r.name}`} onClick={()=>open(r)}><Pencil size={15}/></button></td></tr>)}</tbody></table></div>{!visible.length&&<div className="workspace-empty"><Package size={28}/><h3>{status==="inactive"?"Belum ada item disembunyikan":"Varian tidak ditemukan"}</h3><p>{status==="inactive"?"Item yang disembunyikan akan muncul di sini.":"Ubah pencarian atau tambahkan varian ke produk ini."}</p></div>}<div className="table-footer"><span>Menampilkan {filtered.length? page*25+1:0}–{Math.min((page+1)*25,filtered.length)} dari {filtered.length} varian</span><div><button className="square-button" aria-label="Varian sebelumnya" disabled={!page} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={16}/></button><span>{page+1}</span><button className="square-button" aria-label="Varian berikutnya" disabled={(page+1)*25>=filtered.length} onClick={()=>setPage(p=>p+1)}><ChevronRight size={16}/></button></div></div></section></div>}

  <AdminDrawer ref={providerDialog} className="order-dialog provider-dialog" onClose={()=>setProviderOpen(false)} aria-labelledby="provider-title"><header className="drawer-header"><div><span>Layanan tersedia</span><h2 id="provider-title">Tambah dari {providerName}</h2></div><button className="square-button" aria-label={`Tutup layanan ${providerName}`} onClick={()=>setProviderOpen(false)}><X size={20}/></button></header><div className="drawer-content"><p className="field-note">Pilih layanan untuk mengatur pemetaan, harga jual, dan publikasinya di website.</p><div className="provider-toolbar"><SearchField aria-label={`Cari layanan ${providerName}`} placeholder="Cari produk, layanan, atau SKU" value={providerSearch} onChange={e=>{setProviderSearch(e.target.value);setProviderLimit(30);}}/><CustomSelect aria-label={`Kategori layanan ${providerName}`} value={providerCategory} onChange={e=>{setProviderCategory(e.target.value);setProviderLimit(30);}}><option value="">Semua kategori</option>{providerCategoryOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}</CustomSelect></div><div className="provider-service-list">{filteredProviderItems.slice(0,providerLimit).map(item=><article key={item.code}><div><strong>{item.name}</strong><small>{item.product} ? {item.code}{item.requiresManualReview?" ? Diproses tim admin":""}</small><span>{rupiah(item.price)}{category==="social"?" / 1.000 unit":" harga katalog"}</span></div><button className="outline-button" disabled={!query.data?.canWrite} onClick={()=>importVariant(item)}>Pilih<ArrowRight size={14}/></button></article>)}</div>{filteredProviderItems.length>providerLimit&&<button className="outline-button" onClick={()=>setProviderLimit(n=>n+30)}>Tampilkan lebih banyak</button>}{providerQuery.isPending ? <p role="status">Memuat layanan {providerName}...</p>
    : providerQuery.isError ? <div role="status"><p>{providerQuery.error.message}</p><button className="outline-button" onClick={()=>void providerQuery.refetch()}>Coba lagi</button></div>
    : !filteredProviderItems.length && <p className="workspace-empty" role="status">{providerItems.length?"Layanan tidak ditemukan. Ubah pencarian atau kategori.":"Tidak ada layanan tersedia dari provider."}</p>}</div></AdminDrawer>
  <AdminDrawer ref={dialog} className="order-dialog product-dialog" dismissDisabled={busy} onClose={()=>setDraft(null)} aria-labelledby="variant-title">{draft&&<><header className="drawer-header"><div><span>{draft.managed?"Kelola varian":"Atur varian"}</span><h2 id="variant-title">{draft.name || "Varian baru"}</h2></div><button className="square-button" disabled={busy} aria-label="Tutup editor varian" onClick={()=>setDraft(null)}><X size={20}/></button></header><div className="drawer-content">
   {query.data?.canWrite&&<button className="outline-button" type="button" disabled={busy} aria-haspopup="dialog" onClick={()=>setAssistantOpen(true)}><Sparkles size={16} aria-hidden="true"/>Bantu edit</button>}
   <form className="variant-form" onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy||!query.data?.canWrite}><legend>Pemetaan produk</legend><label>Gunakan produk induk yang ada<CustomSelect aria-label="Pilih produk induk" value={parents.some(p=>p.slug===draft.product_slug)?draft.product_slug:""} onChange={e=>{const p=parents.find(p=>p.slug===e.target.value);if(p)setDraft({...draft,product:p.name,product_slug:p.slug});}}><option value="">Produk baru / isi sendiri</option>{parents.map(p=><option key={p.slug} value={p.slug}>{p.name}</option>)}</CustomSelect></label><label>Nama produk induk<AdminInput required maxLength={100} value={draft.product} onChange={e=>{const found=parents.find(p=>p.name===e.target.value);setDraft({...draft,product:e.target.value,...(found?{product_slug:found.slug}:{})});}}/></label><label>Slug produk induk<AdminInput required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100} value={draft.product_slug} onChange={e=>setDraft({...draft,product_slug:e.target.value})}/><small>Menentukan halaman produk tempat varian ditampilkan. Gunakan slug yang sama untuk varian satu produk.</small></label><label>Nama varian / subproduk<AdminInput required maxLength={200} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>{(category==="apps"||category==="tasks")&&<label>Jenis paket / tab<AdminInput required maxLength={100} value={draft.section||(category==="tasks"?"Paket tugas":"Pilihan akses")} onChange={e=>setDraft({...draft,section:e.target.value})}/><small>Item dengan jenis yang sama tampil di tab yang sama.</small></label>}<div className="form-two-columns"><label>Provider<AdminInput required maxLength={60} pattern={"[a-z0-9_\\-]+"} readOnly={draft.managed||draft.provider in providerNames} value={draft.provider} onChange={e=>setDraft({...draft,provider:e.target.value})}/></label><label>SKU provider<AdminInput required maxLength={120} pattern={"[A-Za-z0-9._\\-]+"} readOnly={draft.managed||draft.provider in providerNames} value={draft.provider_code} onChange={e=>setDraft({...draft,provider_code:e.target.value})}/></label></div><p className="field-note">SKU menghubungkan varian dengan layanan provider. Produk dari provider manual memerlukan proses pengiriman tersendiri.</p></fieldset><fieldset disabled={busy||!query.data?.canWrite}><legend>Harga & publikasi</legend>{draft.provider==="melo" ? <p className="field-note">Diproses otomatis melalui Melo H2H.</p>
    : draft.provider==="digiflazz" ? <p className="field-note">Draf Digiflazz dapat disimpan. Publikasi tersedia setelah transaksi Digiflazz diaktifkan.</p>
    : <label>Pemrosesan pesanan<CustomSelect aria-label="Pemrosesan pesanan" value={draft.fulfillment_mode ?? "manual"} disabled={!(draft.provider==="vipayment"||draft.provider==="pusatpanelsmm")} onChange={e=>setDraft({...draft,fulfillment_mode:e.target.value as "manual"|"vipayment"})}>
      <option value="manual">Dikerjakan tim admin</option>
      {(draft.provider==="vipayment"||draft.provider==="pusatpanelsmm")&&!source.get(draft.supplier_code || draft.provider_code)?.requiresManualReview&&<option value="vipayment">Otomatis melalui {providerNames[draft.provider]}</option>}
    </CustomSelect></label>}{category==="social"&&<label>Jumlah layanan per paket<AdminInput required type="number" min={source.get(draft.supplier_code || draft.provider_code)?.minimum || 1} max={source.get(draft.supplier_code || draft.provider_code)?.maximum || 10000000} value={draft.service_quantity||1000} onChange={e=>setDraft({...draft,service_quantity:Number(e.target.value)})}/><small>Harga jual berlaku untuk jumlah unit ini. Sesuaikan nama varian dengan isi paket.</small></label>}<label>Harga jual (Rp)<AdminInput aria-label="Harga jual (Rp)" required type="number" min={1} max={100000000} step={1} value={draft.price||""} onChange={e=>setDraft({...draft,price:Number(e.target.value)})}/>{draft.sourcePrice!==undefined&&<small>Harga katalog awal: {rupiah(draft.sourcePrice)}</small>}</label><label>Harga modal (Rp)<AdminInput aria-label="Harga modal (Rp)" type="number" min={0} max={100000000} step={1} value={draft.cost_price ?? ""} placeholder="Belum diisi" onChange={e=>setDraft({...draft,cost_price:e.target.value===""?null:Number(e.target.value)})}/><small>{draft.provider==="vipayment"?"Otomatis dari harga supplier; dapat diubah untuk laporan keuntungan.":"Isi biaya nyata untuk menghitung keuntungan. Kosong berarti belum diketahui."}</small></label><label>Deskripsi varian<AdminTextarea maxLength={2000} rows={4} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></label><label className="switch-label"><AdminInput type="checkbox" disabled={draft.provider==="digiflazz"} checked={draft.active&&!needsCatalogSelection(draft)} onChange={e=>setDraft({...draft,active:e.target.checked,provider_catalog_selected:e.target.checked&&needsCatalogSelection(draft)||draft.provider_catalog_selected})}/><span><strong>Tampilkan di website</strong><small>Varian nonaktif disembunyikan dari katalog dan checkout.</small></span></label><button className="primary-button" type="submit" disabled={busy||!query.data?.canWrite}>{busy?"Menyimpan…":"Simpan varian"}<ArrowRight size={16}/></button></fieldset></form>{draft.category==="tasks"&&draft.managed&&<TaskPricingEditor key={draft.id} productId={draft.id} basePrice={draft.price} canWrite={!!query.data?.canWrite}/>}{draft.category==="apps"&&draft.managed&&<PremiumRulesEditor productId={draft.id}/>}<section className="variant-promotion">{(draft.managed||draft.sourcePrice!==undefined)&&<div><h3>Hapus varian</h3><p className="field-note">Varian dihapus dari daftar dan website. Pesanan yang sudah dibuat tetap tersimpan.</p>{confirmRemove?<><p role="alert">Hapus varian {draft.name}?</p><button className="outline-button" disabled={busy||!query.data?.canWrite} onClick={()=>void remove()}>Ya, hapus varian</button> <button className="outline-button" disabled={busy} onClick={()=>setConfirmRemove(false)}>Batal</button></>:<button className="outline-button" disabled={busy||!query.data?.canWrite} onClick={()=>setConfirmRemove(true)}><Trash2 size={15}/>Hapus varian</button>}</div>}<h3>Promo varian</h3>{draft.category==="tasks"?<p className="field-note">Kelola harga Joki Tugas dari aturan tarif varian.</p>:!draft.active||(!draft.managed&&draft.provider!=="vipayment")?<p className="field-note">Simpan dan aktifkan varian terlebih dahulu untuk mengatur promo.</p>:promos.error?<p role="alert" className="field-note">{promos.error.message}</p>:<form className="variant-form" onSubmit={e=>{e.preventDefault();void savePromo();}}><fieldset disabled={busy||!query.data?.canWrite}><label>Harga promo (Rp)<AdminInput required type="number" min={1} max={draft.price-1} value={promotion.sale_price||""} onChange={e=>setPromotion({...promotion,sale_price:Number(e.target.value)})}/></label><label>Mulai (waktu perangkat)<AdminInput required type="datetime-local" value={promotion.starts_at} onChange={e=>setPromotion({...promotion,starts_at:e.target.value})}/></label><label>Selesai (waktu perangkat)<AdminInput required type="datetime-local" value={promotion.ends_at} onChange={e=>setPromotion({...promotion,ends_at:e.target.value})}/></label><label className="switch-label"><AdminInput type="checkbox" checked={promotion.active} onChange={e=>setPromotion({...promotion,active:e.target.checked})}/><span>Aktifkan jadwal promo</span></label><button className="outline-button" type="submit" disabled={busy||!query.data?.canWrite}>Simpan promo</button></fieldset></form>}</section>{formMessage&&<p className="workspace-feedback" role="status">{formMessage}</p>}</div></>}</AdminDrawer>

  {assistantOpen&&draft&&query.data?.canWrite&&<AssistantVariantPanel
    variant={draft}
    activePromoPrice={activePromoPrice}
    onClose={()=>setAssistantOpen(false)}
    onAiApplied={published=>{
      setAssistantOpen(false);
      setDraft(null);
      setMessage(published?"Perubahan AI disimpan. Publikasi katalog admin aktif.":"Perubahan AI disimpan. Publikasi katalog admin belum aktif.");
    }}
    onApply={fields=>{
      setDraft(current=>current?{...current,...fields}:current);
      setFormMessage("Perubahan dimasukkan ke editor. Pilih Simpan varian untuk menyimpan.");
    }}
  />}
 </div>;

}
