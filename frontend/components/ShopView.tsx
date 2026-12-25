
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, Reorder } from 'motion/react';
import { ShoppingBag, Plus, Sparkles, CreditCard, Loader2, GripVertical, Trash2 } from 'lucide-react';
import { adminPassword, api } from '../lib/api';
import { ShopProduct } from '../types';
import AddProductModal from './AddProductModal';

interface Props {
  onPurchase: (product: ShopProduct) => void;
  isLoading: boolean;
}

const ORDER_KEY = 'astra_product_order';

// Dragging only changes the order this visitor sees.
function inSavedOrder(products: ShopProduct[]) {
  let order: string[] = [];
  try {
    const saved = JSON.parse(localStorage.getItem(ORDER_KEY) || '[]');
    if (Array.isArray(saved)) order = saved;
  } catch { /* fall back to the shop's own order */ }
  return [...products].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

export default function ShopView({ onPurchase, isLoading }: Props) {
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(() => !!adminPassword.get());
  const [error, setError] = useState('');

  useEffect(() => {
    api<ShopProduct[]>('/products')
      .then(result => setProducts(inSavedOrder(result)))
      .catch(e => setError(e.message));
  }, []);

  const handleReorder = (newOrder: ShopProduct[]) => {
    setProducts(newOrder);
    localStorage.setItem(ORDER_KEY, JSON.stringify(newOrder.map(product => product.id)));
  };

  const handleAddProduct = async (name: string, description: string, imageUrl: string, price: number) => {
    try {
      const product = await api<ShopProduct>('/products', { method: 'POST', body: { name, description, imageUrl, price }, admin: true });
      setProducts(prev => [product, ...prev]);
      setIsModalOpen(false);
    } finally {
      setIsAdmin(!!adminPassword.get());
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      await api(`/products/${encodeURIComponent(id)}`, { method: 'DELETE', admin: true });
      setProducts(prev => prev.filter(p => p.id !== id));
    } catch (e: any) {
      setIsAdmin(!!adminPassword.get());
      alert(e.message);
    }
  };

  return (
    <div className="max-w-6xl mx-auto py-12" role="region" aria-label="Бүтээгдэхүүний дэлгүүр">
      <div className="flex justify-between items-end mb-16">
        <div>
          <h2 className="text-4xl font-serif font-bold text-white mb-4">Astra Дэлгүүр</h2>
          <p className="text-slate-400 font-light max-w-lg tracking-wide uppercase text-[10px]">Таны сүнслэг аялалд зориулсан одод болон сансрын энерги шингэсэн бүтээгдэхүүнүүд.</p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          aria-label="Шинэ бүтээгдэхүүн нэмэх"
          className="flex items-center gap-3 px-6 py-3 bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 rounded-xl border border-indigo-500/30 transition-all active:scale-95 text-[10px] uppercase font-bold tracking-widest focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
        >
          <Plus size={16} />
          Бараа нэмэх
        </button>
      </div>

      {error && <p role="alert" className="mb-8 text-center text-sm text-rose-400">{error}</p>}

      <Reorder.Group 
        axis="y" 
        values={products} 
        onReorder={handleReorder}
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8"
        role="list"
        aria-label="Бүтээгдэхүүний жагсаалт"
      >
        <AnimatePresence mode="popLayout">
          {products.map((product) => (
            <Reorder.Item
              key={product.id}
              value={product}
              role="listitem"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="glass-card group overflow-hidden bg-slate-900/40 border-white/5 active:cursor-grabbing cursor-grab focus-within:ring-2 focus-within:ring-indigo-500/50"
            >
              <div className="aspect-[4/5] overflow-hidden relative">
                <img 
                  src={product.imageUrl} 
                  alt={product.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-all duration-1000 group-hover:scale-110 group-hover:brightness-110"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent opacity-60" />
                
                {/* Drag handle overlay */}
                <div className="absolute top-4 left-4 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <div className="p-2 bg-black/40 backdrop-blur-md rounded-lg border border-white/10">
                    <GripVertical size={16} className="text-slate-400" />
                  </div>
                  {isAdmin && <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteProduct(product.id);
                    }}
                    className="p-2 bg-rose-500/20 hover:bg-rose-500 backdrop-blur-md rounded-lg border border-rose-500/30 text-rose-400 hover:text-white transition-all pointer-events-auto"
                    title="Устгах"
                  >
                    <Trash2 size={16} />
                  </button>}
                </div>

                <div className="absolute top-4 right-4 bg-indigo-600 text-white px-4 py-2 rounded-full font-bold text-xs shadow-lg shadow-indigo-600/30">
                  ${product.price}
                </div>
              </div>
              
              <div className="p-8">
                <h3 className="text-xl font-serif text-white mb-4 group-hover:text-indigo-400 transition-colors uppercase tracking-wider">{product.name}</h3>
                <p className="text-sm text-slate-500 leading-relaxed mb-8 line-clamp-3 font-light italic">"{product.description}"</p>
                
                <button
                  onClick={() => onPurchase(product)}
                  disabled={isLoading}
                  className="w-full py-4 bg-white/5 hover:bg-white text-slate-400 hover:text-black rounded-xl border border-white/10 transition-all flex items-center justify-center gap-3 active:scale-95 group/btn overflow-hidden relative"
                >
                  <div className="absolute inset-0 bg-indigo-600 translate-y-full group-hover/btn:translate-y-0 transition-transform duration-500" />
                  <span className="relative z-10 flex items-center gap-3 text-[10px] uppercase font-bold tracking-widest">
                    {isLoading ? <Loader2 size={16} className="animate-spin" /> : <ShoppingBag size={16} />}
                    ХУДАЛДАН АВАХ
                  </span>
                </button>
              </div>
            </Reorder.Item>
          ))}
        </AnimatePresence>
      </Reorder.Group>

      <AddProductModal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        onAdd={handleAddProduct}
      />
    </div>
  );
}
