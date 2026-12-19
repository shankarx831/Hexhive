import React, { useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Package,
  Plus,
  Search,
  RefreshCw,
  ArrowDownLeft,
  ArrowUpRight,
  Edit3,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  History,
  LayoutDashboard,
  Boxes,
  Image as ImageIcon,
  X,
  Sun,
  Moon,
  Monitor,
  Layers,
  User,
  Phone,
  Calendar,
  Clock,
  RotateCcw,
  ClipboardList,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../services/api';

const STATUS_STYLES = {
  in_stock: {
    label: 'Available',
    badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
  low_stock: {
    label: 'Low Stock',
    badge: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  out_of_stock: {
    label: 'All Borrowed',
    badge: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
    dot: 'bg-red-500',
  },
};

function getDueBadge(loan) {
  if (loan.status === 'returned') {
    return {
      label: 'Returned',
      className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
    };
  }
  if (loan.due_status === 'overdue') {
    const days = Math.abs(loan.days_until_due ?? 0);
    return {
      label: `${days}d overdue`,
      className: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
    };
  }
  if (loan.due_status === 'due_soon') {
    const days = loan.days_until_due ?? 0;
    return {
      label: days === 0 ? 'Due today' : `Due in ${days}d`,
      className: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    };
  }
  if (loan.due_status === 'on_time' && loan.days_until_due != null) {
    return {
      label: `Due in ${loan.days_until_due}d`,
      className: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
    };
  }
  return {
    label: 'No return date',
    className: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300',
  };
}

function formatDate(iso) {
  if (!iso) return 'Not set';
  try {
    const normalized = iso.length === 10 ? `${iso}T00:00:00` : iso;
    return new Date(normalized).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function formatDateTime(iso) {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

/* ---------------- Add / Edit Lab Item Modal ---------------- */
const ProductModal = ({ isOpen, product, onClose, onSave, busy }) => {
  const isEdit = Boolean(product);
  const fileInputRef = useRef(null);

  const [form, setForm] = useState({
    name: '',
    sku: '',
    category: 'Lab Hardware',
    description: '',
    quantity: '1',
    unit: 'pcs',
    min_stock: '2',
  });
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setForm({
        name: product?.name || '',
        sku: product?.sku || '',
        category: product?.category || 'Lab Hardware',
        description: product?.description || '',
        quantity: String(product?.quantity ?? 1),
        unit: product?.unit || 'pcs',
        min_stock: String(product?.min_stock ?? 2),
      });
      setImageFile(null);
      setRemoveImage(false);
      setImagePreview(product?.image_url ? resolveMediaUrl(product.image_url) : null);
      setLocalError('');
    }
  }, [isOpen, product]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLocalError('Please select a valid image file (PNG, JPG, WEBP, or GIF).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setLocalError('Image must be 5 MB or smaller.');
      return;
    }
    setLocalError('');
    setImageFile(file);
    setRemoveImage(false);
    setImagePreview(URL.createObjectURL(file));
  };

  const clearImage = () => {
    setImageFile(null);
    setImagePreview(null);
    setRemoveImage(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setLocalError('Item name is required.');
      return;
    }
    const fd = new FormData();
    fd.append('name', form.name.trim());
    fd.append('sku', form.sku.trim());
    fd.append('category', form.category.trim() || 'Lab Hardware');
    fd.append('description', form.description.trim());
    fd.append('unit', form.unit.trim() || 'pcs');
    fd.append('min_stock', String(Math.max(0, parseInt(form.min_stock || '0', 10) || 0)));
    fd.append('unit_price', '0');
    if (!isEdit) {
      fd.append('quantity', String(Math.max(0, parseInt(form.quantity || '0', 10) || 0)));
    } else {
      fd.append('remove_image', removeImage ? 'true' : 'false');
    }
    if (imageFile) {
      fd.append('image', imageFile);
    }

    const res = await onSave(fd, product?.id);
    if (res?.success) {
      onClose();
    } else if (res?.error) {
      setLocalError(res.error);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-2xl p-6 md:p-8"
            initial={{ scale: 0.94, opacity: 0, y: 16 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: 16 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-2xl font-bold font-heading text-primary dark:text-white">
                  {isEdit ? 'Edit Lab Item' : 'Add Lab Item'}
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {isEdit
                    ? 'Update item details, photo, or low-stock alert threshold.'
                    : 'Register lab equipment or kits so you can track who borrows them.'}
                </p>
              </div>
              <button
                onClick={onClose}
                className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {localError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-600 dark:text-red-400">
                {localError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Image Upload */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                  Item Photo
                </label>
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="w-28 h-28 rounded-xl border-2 border-dashed border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 flex items-center justify-center overflow-hidden flex-shrink-0">
                    {imagePreview ? (
                      <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon className="w-8 h-8 text-gray-400" />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 rounded-xl text-sm font-semibold bg-accent/10 text-primary dark:text-accent-light hover:bg-accent/20 transition"
                    >
                      {imagePreview ? 'Change Photo' : 'Upload Photo'}
                    </button>
                    {imagePreview && (
                      <button
                        type="button"
                        onClick={clearImage}
                        className="px-3 py-2 rounded-xl text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition"
                      >
                        Remove
                      </button>
                    )}
                    <p className="w-full text-xs text-gray-400">PNG, JPG, WEBP, GIF up to 5 MB</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                    Item Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g., Raspberry Pi 5 Kit"
                    className="input-premium"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                    Asset Tag / SKU
                  </label>
                  <input
                    type="text"
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="e.g., LAB-RPI-01"
                    className="input-premium"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                    Category
                  </label>
                  <input
                    type="text"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    placeholder="e.g., Lab Hardware, Cables, Sensors"
                    className="input-premium"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                    Unit
                  </label>
                  <input
                    type="text"
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    placeholder="pcs, kit, set, cable"
                    className="input-premium"
                  />
                </div>
                {!isEdit && (
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                      Quantity in Lab
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={form.quantity}
                      onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                      className="input-premium"
                    />
                  </div>
                )}
                <div className={isEdit ? 'sm:col-span-2' : ''}>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                    Low Stock Alert At
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.min_stock}
                    onChange={(e) => setForm({ ...form, min_stock: e.target.value })}
                    className="input-premium"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  Shelf / Lab Notes
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Optional specs, shelf/cabinet location, or accessories included..."
                  className="input-premium resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-6 py-2.5 rounded-xl text-sm font-semibold bg-accent text-white hover:bg-accent-light shadow-md shadow-accent/20 disabled:opacity-60 transition"
                >
                  {busy ? 'Saving...' : isEdit ? 'Save Changes' : 'Add Lab Item'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ---------------- Borrow Lab Item Modal ---------------- */
const BorrowModal = ({ isOpen, product, onClose, onSubmit, busy }) => {
  const [quantity, setQuantity] = useState('1');
  const [borrowerName, setBorrowerName] = useState('');
  const [borrowerPhone, setBorrowerPhone] = useState('');
  const [expectedReturnDate, setExpectedReturnDate] = useState('');
  const [note, setNote] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setQuantity('1');
      setBorrowerName('');
      setBorrowerPhone('');
      // Leave return date blank or let admin pick quickly
      setExpectedReturnDate('');
      setNote('');
      setLocalError('');
    }
  }, [isOpen, product]);

  if (!product) return null;

  const qtyNum = parseInt(quantity || '0', 10) || 0;
  const remaining = product.quantity - qtyNum;

  const setQuickReturnDays = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    setExpectedReturnDate(`${yyyy}-${mm}-${dd}`);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (qtyNum <= 0) {
      setLocalError('Quantity must be at least 1.');
      return;
    }
    if (qtyNum > product.quantity) {
      setLocalError(`Only ${product.quantity} ${product.unit} available in lab.`);
      return;
    }
    const res = await onSubmit({
      product_id: product.id,
      quantity: qtyNum,
      borrower_name: borrowerName.trim(),
      borrower_phone: borrowerPhone.trim(),
      expected_return_date: expectedReturnDate || null,
      note: note.trim(),
    });
    if (res?.success) {
      onClose();
    } else if (res?.error) {
      setLocalError(res.error);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-2xl p-6"
            initial={{ scale: 0.94, opacity: 0, y: 16 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: 16 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between mb-5">
              <div>
                <h2 className="text-xl font-bold font-heading text-primary dark:text-white">
                  Issue / Borrow Lab Item
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                  {product.name} • Available: <strong className="text-gray-800 dark:text-gray-200">{product.quantity} {product.unit}</strong>
                </p>
              </div>
              <button
                onClick={onClose}
                className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {localError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-600 dark:text-red-400">
                {localError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  Quantity ({product.unit})
                </label>
                <input
                  type="number"
                  min="1"
                  max={Math.max(1, product.quantity)}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="input-premium"
                />
                <p className={`mt-1 text-xs font-medium ${remaining < 0 ? 'text-red-500' : 'text-gray-500 dark:text-gray-400'}`}>
                  Remaining in lab: {remaining} {product.unit}
                </p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  Borrower Name <span className="font-normal text-gray-400">(optional)</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={borrowerName}
                    onChange={(e) => setBorrowerName(e.target.value)}
                    placeholder="e.g., Arjun Kumar / Batch 12"
                    className="input-premium pl-10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  Phone Number <span className="font-normal text-gray-400">(optional)</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="tel"
                    value={borrowerPhone}
                    onChange={(e) => setBorrowerPhone(e.target.value)}
                    placeholder="e.g., 9876543210"
                    className="input-premium pl-10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  Expected Return Date <span className="font-normal text-gray-400">(optional)</span>
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="date"
                    value={expectedReturnDate}
                    onChange={(e) => setExpectedReturnDate(e.target.value)}
                    className="input-premium pl-10"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[
                    { label: 'Today', days: 0 },
                    { label: 'Tomorrow', days: 1 },
                    { label: '+3 days', days: 3 },
                    { label: '+1 week', days: 7 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setQuickReturnDays(opt.days)}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-accent/15 hover:text-primary dark:hover:text-accent-light transition"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  Purpose / Note <span className="font-normal text-gray-400">(optional)</span>
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g., IoT Workshop, Hackathon team"
                  className="input-premium"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || remaining < 0}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 shadow disabled:opacity-50 transition"
                >
                  {busy ? 'Issuing...' : 'Confirm Borrow'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ---------------- Restock / Add Lab Stock Modal ---------------- */
const RestockModal = ({ isOpen, product, onClose, onSubmit, busy }) => {
  const [quantity, setQuantity] = useState('1');
  const [party, setParty] = useState('');
  const [note, setNote] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setQuantity('1');
      setParty('');
      setNote('');
      setLocalError('');
    }
  }, [isOpen, product]);

  if (!product) return null;

  const qtyNum = parseInt(quantity || '0', 10) || 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (qtyNum <= 0) {
      setLocalError('Quantity must be at least 1.');
      return;
    }
    const res = await onSubmit(product.id, {
      type: 'RECEIVE',
      quantity: qtyNum,
      party: party.trim() || 'Added to Lab',
      note: note.trim(),
    });
    if (res?.success) {
      onClose();
    } else if (res?.error) {
      setLocalError(res.error);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-2xl p-6"
            initial={{ scale: 0.94, opacity: 0, y: 16 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: 16 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between mb-5">
              <div>
                <h2 className="text-xl font-bold font-heading text-primary dark:text-white">
                  Add Stock to Lab
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                  {product.name} • Current: <strong className="text-gray-800 dark:text-gray-200">{product.quantity} {product.unit}</strong>
                </p>
              </div>
              <button onClick={onClose} className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            {localError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-600 dark:text-red-400">
                {localError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  Quantity to Add ({product.unit})
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="input-premium"
                />
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  New available count: {product.quantity + qtyNum} {product.unit}
                </p>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  Source <span className="font-normal text-gray-400">(optional)</span>
                </label>
                <input
                  type="text"
                  value={party}
                  onChange={(e) => setParty(e.target.value)}
                  placeholder="e.g., New lab purchase / donation"
                  className="input-premium"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  Note <span className="font-normal text-gray-400">(optional)</span>
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Condition or remarks"
                  className="input-premium"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 shadow disabled:opacity-50"
                >
                  {busy ? 'Adding...' : 'Add to Lab'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ---------------- Return Borrowed Item Modal ---------------- */
const ReturnModal = ({ isOpen, loan, onClose, onSubmit, busy }) => {
  const [quantity, setQuantity] = useState('1');
  const [note, setNote] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (isOpen && loan) {
      setQuantity(String(loan.quantity_remaining));
      setNote('');
      setLocalError('');
    }
  }, [isOpen, loan]);

  if (!loan) return null;

  const qtyNum = parseInt(quantity || '0', 10) || 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (qtyNum <= 0 || qtyNum > loan.quantity_remaining) {
      setLocalError(`Enter a quantity between 1 and ${loan.quantity_remaining}.`);
      return;
    }
    const res = await onSubmit(loan.id, { quantity: qtyNum, note: note.trim() });
    if (res?.success) {
      onClose();
    } else if (res?.error) {
      setLocalError(res.error);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-2xl p-6"
            initial={{ scale: 0.94, opacity: 0, y: 16 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: 16 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="text-xl font-bold font-heading text-primary dark:text-white">
                  Mark Item Returned
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                  {loan.product_name} • Borrowed by <strong>{loan.borrower_name || 'Lab Borrower'}</strong>
                </p>
              </div>
              <button onClick={onClose} className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            {localError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-600 dark:text-red-400">
                {localError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  Quantity Returned (out of {loan.quantity_remaining})
                </label>
                <input
                  type="number"
                  min="1"
                  max={loan.quantity_remaining}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="input-premium"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  Return Condition / Note <span className="font-normal text-gray-400">(optional)</span>
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g., Good condition, all cables included"
                  className="input-premium"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 shadow disabled:opacity-50"
                >
                  <RotateCcw className="w-4 h-4" />
                  {busy ? 'Returning...' : 'Confirm Return'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ---------------- Main Lab Inventory Page ---------------- */
const Inventory = () => {
  const {
    products,
    filteredProducts,
    filteredLoans,
    activeLoansCount,
    filteredTransactions,
    insights,
    categories,
    filters,
    loading,
    mutating,
    error,
    lastSyncedAt,
    refreshAll,
    addProduct,
    editProduct,
    removeProduct,
    borrowProduct,
    markLoanReturned,
    recordTransaction,
    updateFilter,
    clearError,
  } = useInventory();

  const { themeMode, setThemeMode } = useTheme();
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState('insights'); // 'insights' | 'loans' | 'products' | 'transactions'
  const [productModal, setProductModal] = useState({ open: false, product: null });
  const [borrowModal, setBorrowModal] = useState({ open: false, product: null });
  const [restockModal, setRestockModal] = useState({ open: false, product: null });
  const [returnModal, setReturnModal] = useState({ open: false, loan: null });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const showToast = (message, tone = 'success') => {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 3200);
  };

  const handleSaveProduct = async (formData, productId) => {
    const res = productId ? await editProduct(productId, formData) : await addProduct(formData);
    if (res.success) {
      showToast(productId ? 'Lab item updated.' : 'Lab item added to inventory.');
    }
    return res;
  };

  const handleBorrowSubmit = async (payload) => {
    const res = await borrowProduct(payload);
    if (res.success) {
      const who = payload.borrower_name || 'Lab Borrower';
      showToast(`Issued ${payload.quantity} ${res.product.unit} of ${res.product.name} to ${who}.`);
    }
    return res;
  };

  const handleReturnSubmit = async (loanId, payload) => {
    const res = await markLoanReturned(loanId, payload);
    if (res.success) {
      showToast(`Marked ${payload.quantity} of ${res.loan.product_name} as returned.`);
    }
    return res;
  };

  const handleRestockSubmit = async (productId, payload) => {
    const res = await recordTransaction(productId, payload);
    if (res.success) {
      showToast(`Added ${payload.quantity} ${res.product.unit} to ${res.product.name}.`);
    }
    return res;
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const res = await removeProduct(deleteTarget.id);
    if (res.success) {
      showToast(`Deleted "${deleteTarget.name}".`);
      setDeleteTarget(null);
    }
  };

  const totalProducts = insights?.total_products ?? 0;
  const inStockCount = insights?.in_stock_count ?? 0;
  const lowStockCount = insights?.low_stock_count ?? 0;
  const outOfStockCount = insights?.out_of_stock_count ?? 0;
  const overdueCount = insights?.overdue_loans_count ?? 0;

  return (
    <main className="flex-grow max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-10">
      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className={`fixed top-24 right-4 z-50 px-5 py-3 rounded-xl shadow-xl text-sm font-semibold flex items-center gap-2 ${
              toast.tone === 'error' ? 'bg-red-600 text-white' : 'bg-primary text-white dark:bg-accent'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            {toast.message}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-8">
        <div>
          <div className="flex items-center gap-2 text-accent font-semibold text-sm mb-1">
            <Boxes className="w-4 h-4" />
            <span>HexHive Lab Equipment Tracker</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-bold font-heading text-primary dark:text-white">
            Lab Inventory & Lending
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Signed in as <strong>{user?.username}</strong> • Track borrowed lab items, who has them, and when they return
            {lastSyncedAt && (
              <> • Synced {lastSyncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Adaptive Theme Switcher */}
          <div
            className="inline-flex items-center p-1 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700"
            role="group"
            aria-label="Theme mode"
          >
            {[
              { id: 'system', label: 'System', Icon: Monitor },
              { id: 'light', label: 'Light', Icon: Sun },
              { id: 'dark', label: 'Dark', Icon: Moon },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setThemeMode(id)}
                title={`${label} theme`}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  themeMode === id
                    ? 'bg-white dark:bg-gray-900 text-primary dark:text-accent-light shadow-sm'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          <button
            onClick={refreshAll}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 transition"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            onClick={() => setProductModal({ open: true, product: null })}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-accent text-white hover:bg-accent-light shadow-md shadow-accent/25 transition"
          >
            <Plus className="w-4 h-4" />
            Add Lab Item
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-red-700 dark:text-red-300">
            <AlertTriangle className="w-5 h-5 flex-shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={clearError} className="text-red-500 hover:text-red-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 mb-6 border-b border-gray-200 dark:border-gray-800 overflow-x-auto">
        {[
          { id: 'insights', label: 'Insights', Icon: LayoutDashboard },
          { id: 'loans', label: `Borrowed (${activeLoansCount})`, Icon: ClipboardList, alert: overdueCount > 0 },
          { id: 'products', label: `Lab Items (${products.length})`, Icon: Package },
          { id: 'transactions', label: `History (${filteredTransactions.length})`, Icon: History },
        ].map(({ id, label, Icon, alert }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`relative inline-flex items-center gap-2 px-5 py-3.5 text-sm font-semibold whitespace-nowrap transition ${
                active
                  ? 'text-primary dark:text-accent-light'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
              {alert && (
                <span className="w-2 h-2 rounded-full bg-red-500" title={`${overdueCount} overdue`} />
              )}
              {active && (
                <motion.div
                  layoutId="inventoryTabBar"
                  className="absolute bottom-0 left-0 right-0 h-0.5 bg-accent rounded-full"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* ---------------- TAB 1: INSIGHTS ---------------- */}
      {activeTab === 'insights' && (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-panel p-5 rounded-2xl border border-gray-200/70 dark:border-gray-800">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-gray-500 dark:text-gray-400">Total Lab Items</span>
                <div className="p-2 rounded-xl bg-primary/10 dark:bg-accent/20 text-primary dark:text-accent-light">
                  <Package className="w-5 h-5" />
                </div>
              </div>
              <p className="text-3xl font-bold font-heading text-gray-900 dark:text-white">
                {totalProducts}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {insights?.total_owned_units ?? 0} total units owned
              </p>
            </div>

            <div className="glass-panel p-5 rounded-2xl border border-gray-200/70 dark:border-gray-800">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-gray-500 dark:text-gray-400">Available in Lab</span>
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              </div>
              <p className="text-3xl font-bold font-heading text-gray-900 dark:text-white">
                {insights?.total_available_units ?? 0}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                Ready to be borrowed
              </p>
            </div>

            <div className="glass-panel p-5 rounded-2xl border border-gray-200/70 dark:border-gray-800">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-gray-500 dark:text-gray-400">Currently Borrowed</span>
                <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                  <ArrowUpRight className="w-5 h-5" />
                </div>
              </div>
              <p className="text-3xl font-bold font-heading text-gray-900 dark:text-white">
                {insights?.total_borrowed_units ?? 0}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                Across {insights?.active_loans_count ?? 0} active borrow records
              </p>
            </div>

            <div
              className={`glass-panel p-5 rounded-2xl border ${
                overdueCount > 0
                  ? 'border-red-300 dark:border-red-800 bg-red-50/40 dark:bg-red-900/10'
                  : 'border-gray-200/70 dark:border-gray-800'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-gray-500 dark:text-gray-400">Overdue Returns</span>
                <div
                  className={`p-2 rounded-xl ${
                    overdueCount > 0
                      ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                      : 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
                  }`}
                >
                  <Clock className="w-5 h-5" />
                </div>
              </div>
              <p className={`text-3xl font-bold font-heading ${overdueCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'}`}>
                {overdueCount}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {insights?.due_soon_loans_count ?? 0} due within 2 days
              </p>
            </div>
          </div>

          {/* Active Borrowed Items Snapshot */}
          <div className="glass-panel p-6 rounded-2xl border border-gray-200/70 dark:border-gray-800">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold font-heading text-primary dark:text-white flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-accent" />
                Currently Borrowed Items
              </h2>
              <button
                onClick={() => setActiveTab('loans')}
                className="text-xs font-semibold text-accent hover:underline"
              >
                View all ({activeLoansCount})
              </button>
            </div>
            {(insights?.active_loans?.length ?? 0) === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">
                All lab items are currently in the lab. Nothing is borrowed out right now.
              </p>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800">
                {insights.active_loans.map((loan) => {
                  const badge = getDueBadge(loan);
                  return (
                    <div key={loan.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-gray-900 dark:text-white">
                            {loan.product_name}
                          </p>
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                            ×{loan.quantity_remaining}
                          </span>
                          <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${badge.className}`}>
                            {badge.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-gray-400 mt-1">
                          <span className="inline-flex items-center gap-1">
                            <User className="w-3.5 h-3.5" />
                            {loan.borrower_name || 'Unspecified borrower'}
                          </span>
                          {loan.borrower_phone && (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="w-3.5 h-3.5" />
                              {loan.borrower_phone}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            Return: {formatDate(loan.expected_return_date)}
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={() => setReturnModal({ open: true, loan })}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition self-start sm:self-center flex-shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Mark Returned
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Availability Health + Category Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="glass-panel p-6 rounded-2xl border border-gray-200/70 dark:border-gray-800">
              <h2 className="text-lg font-bold font-heading text-primary dark:text-white mb-4 flex items-center gap-2">
                <Layers className="w-5 h-5 text-accent" />
                Lab Availability Overview
              </h2>
              {totalProducts === 0 ? (
                <div className="text-center py-8 text-gray-500 dark:text-gray-400">
                  <Package className="w-10 h-10 mx-auto mb-2 opacity-40" />
                  <p className="text-sm mb-3">No lab items added yet.</p>
                  <button
                    onClick={() => setProductModal({ open: true, product: null })}
                    className="px-4 py-2 rounded-xl text-sm font-semibold bg-accent text-white hover:bg-accent-light transition"
                  >
                    Add Your First Lab Item
                  </button>
                </div>
              ) : (
                <>
                  <div className="w-full h-4 rounded-full overflow-hidden flex bg-gray-200 dark:bg-gray-800 mb-5">
                    <div
                      className="bg-emerald-500 h-full transition-all"
                      style={{ width: `${(inStockCount / totalProducts) * 100}%` }}
                    />
                    <div
                      className="bg-amber-500 h-full transition-all"
                      style={{ width: `${(lowStockCount / totalProducts) * 100}%` }}
                    />
                    <div
                      className="bg-red-500 h-full transition-all"
                      style={{ width: `${(outOfStockCount / totalProducts) * 100}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/20">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto mb-1" />
                      <p className="text-xl font-bold text-gray-900 dark:text-white">{inStockCount}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">Available</p>
                    </div>
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 mx-auto mb-1" />
                      <p className="text-xl font-bold text-gray-900 dark:text-white">{lowStockCount}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">Low Stock</p>
                    </div>
                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20">
                      <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 mx-auto mb-1" />
                      <p className="text-xl font-bold text-gray-900 dark:text-white">{outOfStockCount}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">All Borrowed</p>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="glass-panel p-6 rounded-2xl border border-gray-200/70 dark:border-gray-800">
              <h2 className="text-lg font-bold font-heading text-primary dark:text-white mb-4">
                Category Breakdown
              </h2>
              {(insights?.categories?.length ?? 0) === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400 py-8 text-center">
                  Categories will appear automatically once you add lab items.
                </p>
              ) : (
                <div className="space-y-3">
                  {insights.categories.map((cat) => {
                    const totalCat = cat.units + cat.borrowed;
                    const maxCat = Math.max(1, insights.categories[0].units + insights.categories[0].borrowed);
                    return (
                      <div key={cat.category}>
                        <div className="flex items-center justify-between text-sm mb-1">
                          <span className="font-semibold text-gray-800 dark:text-gray-200">
                            {cat.category} <span className="text-xs font-normal text-gray-400">({cat.count} items)</span>
                          </span>
                          <span className="text-xs text-gray-600 dark:text-gray-300 font-medium">
                            {cat.units} in lab • {cat.borrowed} borrowed
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden flex">
                          <div
                            className="h-full bg-emerald-500 transition-all"
                            style={{ width: `${(cat.units / maxCat) * 100}%` }}
                          />
                          <div
                            className="h-full bg-amber-500 transition-all"
                            style={{ width: `${(cat.borrowed / maxCat) * 100}%` }}
                          />
                        </div>
                        <p className="sr-only">{totalCat} total units</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- TAB 2: BORROWED / LOANS ---------------- */}
      {activeTab === 'loans' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={filters.loanSearch}
                onChange={(e) => updateFilter('loanSearch', e.target.value)}
                placeholder="Search by item, tag, borrower name, phone, or note..."
                className="input-premium pl-10"
              />
            </div>
            <div className="inline-flex p-1 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 self-start">
              {[
                { id: 'active', label: 'Active' },
                { id: 'overdue', label: 'Overdue' },
                { id: 'returned', label: 'Returned' },
                { id: 'all', label: 'All' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => updateFilter('loanStatus', opt.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                    filters.loanStatus === opt.id
                      ? 'bg-white dark:bg-gray-900 text-primary dark:text-accent-light shadow-sm'
                      : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="glass-panel rounded-2xl border border-gray-200/70 dark:border-gray-800 overflow-hidden">
            {filteredLoans.length === 0 ? (
              <div className="p-12 text-center text-gray-500 dark:text-gray-400">
                <ClipboardList className="w-10 h-10 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No borrow records match this filter.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 dark:bg-gray-800/80 text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    <tr>
                      <th className="px-5 py-3.5">Lab Item</th>
                      <th className="px-5 py-3.5">Qty</th>
                      <th className="px-5 py-3.5">Borrower</th>
                      <th className="px-5 py-3.5">Borrowed On</th>
                      <th className="px-5 py-3.5">Expected Return</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5">Note</th>
                      <th className="px-5 py-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {filteredLoans.map((loan) => {
                      const badge = getDueBadge(loan);
                      return (
                        <tr key={loan.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition">
                          <td className="px-5 py-3.5">
                            <p className="font-semibold text-gray-900 dark:text-white">{loan.product_name}</p>
                            {loan.product_sku && <p className="text-xs text-gray-400">{loan.product_sku}</p>}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            {loan.status === 'returned' ? (
                              <span className="text-gray-500 dark:text-gray-400">{loan.quantity_borrowed} returned</span>
                            ) : (
                              <span className="font-bold text-gray-900 dark:text-white">
                                {loan.quantity_remaining}
                                {loan.quantity_returned > 0 && (
                                  <span className="text-xs font-normal text-gray-400"> / {loan.quantity_borrowed}</span>
                                )}
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            <p className="font-medium text-gray-900 dark:text-white">
                              {loan.borrower_name || <span className="text-gray-400 italic">Not provided</span>}
                            </p>
                            {loan.borrower_phone && (
                              <p className="text-xs text-gray-500 dark:text-gray-400 inline-flex items-center gap-1">
                                <Phone className="w-3 h-3" />
                                {loan.borrower_phone}
                              </p>
                            )}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap text-gray-500 dark:text-gray-400">
                            {formatDate(loan.borrowed_at)}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap text-gray-700 dark:text-gray-300">
                            {loan.status === 'returned' ? (
                              <span>Returned {formatDate(loan.returned_at)}</span>
                            ) : (
                              formatDate(loan.expected_return_date)
                            )}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold ${badge.className}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-gray-500 dark:text-gray-400 max-w-xs truncate">
                            {loan.note || '-'}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap text-right">
                            {loan.status !== 'returned' ? (
                              <button
                                onClick={() => setReturnModal({ open: true, loan })}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Return
                              </button>
                            ) : (
                              <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">Completed</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- TAB 3: LAB ITEMS ---------------- */}
      {activeTab === 'products' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={filters.search}
                onChange={(e) => updateFilter('search', e.target.value)}
                placeholder="Search lab items by name, asset tag, category, or notes..."
                className="input-premium pl-10"
              />
            </div>
            <select
              value={filters.category}
              onChange={(e) => updateFilter('category', e.target.value)}
              className="input-premium md:w-48"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'ALL' ? 'All Categories' : cat}
                </option>
              ))}
            </select>
            <select
              value={filters.stock_status}
              onChange={(e) => updateFilter('stock_status', e.target.value)}
              className="input-premium md:w-44"
            >
              <option value="ALL">All Statuses</option>
              <option value="in_stock">Available</option>
              <option value="low_stock">Low Stock</option>
              <option value="out_of_stock">All Borrowed</option>
            </select>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="glass-panel rounded-2xl border border-gray-200/70 dark:border-gray-800 p-12 text-center">
              <Package className="w-12 h-12 mx-auto text-gray-400 mb-3" />
              <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-1">
                No lab items found
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">
                {products.length === 0
                  ? 'Add your first lab item to start tracking borrows and returns.'
                  : 'Try adjusting your search or filter criteria.'}
              </p>
              {products.length === 0 && (
                <button
                  onClick={() => setProductModal({ open: true, product: null })}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-accent text-white hover:bg-accent-light transition"
                >
                  <Plus className="w-4 h-4" />
                  Add Lab Item
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredProducts.map((product) => {
                const st = STATUS_STYLES[product.stock_status] || STATUS_STYLES.in_stock;
                const imgUrl = resolveMediaUrl(product.image_url);
                return (
                  <motion.div
                    key={product.id}
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="glass-panel rounded-2xl border border-gray-200/70 dark:border-gray-800 overflow-hidden flex flex-col"
                  >
                    <div className="relative h-44 bg-gray-100 dark:bg-gray-800 flex items-center justify-center overflow-hidden">
                      {imgUrl ? (
                        <img src={imgUrl} alt={product.name} className="w-full h-full object-cover" />
                      ) : (
                        <ImageIcon className="w-12 h-12 text-gray-300 dark:text-gray-600" />
                      )}
                      <span
                        className={`absolute top-3 right-3 px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 backdrop-blur-sm ${st.badge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                        {st.label}
                      </span>
                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-xs font-medium bg-black/55 text-white backdrop-blur-sm">
                        {product.category}
                      </span>
                    </div>

                    <div className="p-5 flex-1 flex flex-col">
                      <div className="mb-3">
                        <h3 className="text-lg font-bold font-heading text-gray-900 dark:text-white truncate">
                          {product.name}
                        </h3>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          {product.sku ? `Tag: ${product.sku}` : 'No asset tag'}
                        </p>
                      </div>

                      {product.description && (
                        <p className="text-sm text-gray-600 dark:text-gray-400 line-clamp-2 mb-4">
                          {product.description}
                        </p>
                      )}

                      <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 mb-4 mt-auto">
                        <div>
                          <p className="text-xs text-gray-500 dark:text-gray-400">Available</p>
                          <p className="text-base font-bold text-emerald-700 dark:text-emerald-400">
                            {product.quantity} <span className="text-xs font-normal text-gray-500">{product.unit}</span>
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-gray-500 dark:text-gray-400">Borrowed Out</p>
                          <p className="text-base font-bold text-amber-600 dark:text-amber-400">
                            {product.borrowed_quantity ?? 0} <span className="text-xs font-normal text-gray-500">{product.unit}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setBorrowModal({ open: true, product })}
                          disabled={product.quantity === 0}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-40 transition"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          Borrow
                        </button>
                        <button
                          onClick={() => setRestockModal({ open: true, product })}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/20 transition"
                        >
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                          Add Stock
                        </button>
                        <button
                          onClick={() => setProductModal({ open: true, product })}
                          title="Edit"
                          className="p-2 rounded-xl text-gray-500 hover:text-primary dark:hover:text-accent-light hover:bg-gray-100 dark:hover:bg-gray-800 transition"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(product)}
                          title="Delete"
                          className="p-2 rounded-xl text-gray-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ---------------- TAB 4: HISTORY LOG ---------------- */}
      {activeTab === 'transactions' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={filters.txSearch}
                onChange={(e) => updateFilter('txSearch', e.target.value)}
                placeholder="Search history by item, borrower name, phone, note, or admin..."
                className="input-premium pl-10"
              />
            </div>
            <div className="inline-flex p-1 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 self-start">
              {[
                { id: 'ALL', label: 'All' },
                { id: 'GIVE', label: 'Borrowed (Out)' },
                { id: 'RECEIVE', label: 'Returned / Added (In)' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => updateFilter('txType', opt.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                    filters.txType === opt.id
                      ? 'bg-white dark:bg-gray-900 text-primary dark:text-accent-light shadow-sm'
                      : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="glass-panel rounded-2xl border border-gray-200/70 dark:border-gray-800 overflow-hidden">
            {filteredTransactions.length === 0 ? (
              <div className="p-12 text-center text-gray-500 dark:text-gray-400">
                <History className="w-10 h-10 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No matching activity logs found.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 dark:bg-gray-800/80 text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    <tr>
                      <th className="px-5 py-3.5">Date & Time</th>
                      <th className="px-5 py-3.5">Action</th>
                      <th className="px-5 py-3.5">Lab Item</th>
                      <th className="px-5 py-3.5">Qty</th>
                      <th className="px-5 py-3.5">Lab Balance</th>
                      <th className="px-5 py-3.5">Borrower / Source</th>
                      <th className="px-5 py-3.5">Return By</th>
                      <th className="px-5 py-3.5">Note</th>
                      <th className="px-5 py-3.5">By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {filteredTransactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition">
                        <td className="px-5 py-3.5 whitespace-nowrap text-gray-500 dark:text-gray-400">
                          {formatDateTime(tx.created_at)}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                              tx.type === 'RECEIVE'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                            }`}
                          >
                            {tx.type === 'RECEIVE' ? (
                              <ArrowDownLeft className="w-3 h-3" />
                            ) : (
                              <ArrowUpRight className="w-3 h-3" />
                            )}
                            {tx.type === 'GIVE' ? 'BORROWED' : tx.loan_id ? 'RETURNED' : 'ADDED'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-gray-900 dark:text-white">{tx.product_name}</p>
                          {tx.product_sku && <p className="text-xs text-gray-400">{tx.product_sku}</p>}
                        </td>
                        <td
                          className={`px-5 py-3.5 font-bold whitespace-nowrap ${
                            tx.type === 'RECEIVE'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {tx.type === 'RECEIVE' ? '+' : '-'}{tx.quantity}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap text-gray-600 dark:text-gray-300">
                          {tx.previous_quantity} → <strong>{tx.new_quantity}</strong>
                        </td>
                        <td className="px-5 py-3.5 text-gray-700 dark:text-gray-300">
                          {tx.borrower_name || tx.party || '-'}
                          {tx.borrower_phone && (
                            <div className="text-xs text-gray-400">{tx.borrower_phone}</div>
                          )}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap text-gray-500 dark:text-gray-400">
                          {tx.expected_return_date ? formatDate(tx.expected_return_date) : '-'}
                        </td>
                        <td className="px-5 py-3.5 text-gray-500 dark:text-gray-400 max-w-xs truncate">
                          {tx.note || '-'}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap text-gray-500 dark:text-gray-400">
                          {tx.performed_by}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      <ProductModal
        isOpen={productModal.open}
        product={productModal.product}
        onClose={() => setProductModal({ open: false, product: null })}
        onSave={handleSaveProduct}
        busy={mutating}
      />

      <BorrowModal
        isOpen={borrowModal.open}
        product={borrowModal.product}
        onClose={() => setBorrowModal({ open: false, product: null })}
        onSubmit={handleBorrowSubmit}
        busy={mutating}
      />

      <RestockModal
        isOpen={restockModal.open}
        product={restockModal.product}
        onClose={() => setRestockModal({ open: false, product: null })}
        onSubmit={handleRestockSubmit}
        busy={mutating}
      />

      <ReturnModal
        isOpen={returnModal.open}
        loan={returnModal.loan}
        onClose={() => setReturnModal({ open: false, loan: null })}
        onSubmit={handleReturnSubmit}
        busy={mutating}
      />

      {/* Delete Confirmation */}
      <AnimatePresence>
        {deleteTarget && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setDeleteTarget(null)}
          >
            <motion.div
              className="w-full max-w-sm rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-2xl p-6"
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">
                Delete Lab Item?
              </h3>
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
                Are you sure you want to delete <strong>{deleteTarget.name}</strong>? Historical borrow & return logs will be preserved.
              </p>
              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmDelete}
                  disabled={mutating}
                  className="px-4 py-2 rounded-xl text-sm font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {mutating ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
};

export default Inventory;
