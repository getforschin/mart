import { useEffect, useState } from 'react';
import { LocalProductLot } from '../../shared/types';

interface LotSelectionModalProps {
  productName: string;
  candidates: LocalProductLot[];
  fifoRecommendation: LocalProductLot | null;
  onSelect: (lot: LocalProductLot) => void;
  onCancel: () => void;
}

export function LotSelectionModal({
  productName,
  candidates,
  fifoRecommendation,
  onSelect,
  onCancel,
}: LotSelectionModalProps): JSX.Element {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [candidates]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setIndex((i) => Math.min(candidates.length - 1, i + 1));
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        const lot = candidates[Math.max(0, Math.min(index, candidates.length - 1))];
        if (lot) onSelect(lot);
        return;
      }
      if (/^[1-9]$/.test(event.key)) {
        const idx = Number(event.key) - 1;
        if (idx < candidates.length) {
          event.preventDefault();
          onSelect(candidates[idx]);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [candidates, index, onCancel, onSelect]);

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="lot-modal-title">
      <div className="modal">
        <h2 id="lot-modal-title">Select MRP — {productName}</h2>
        <p className="modal__subtitle">↑↓ then Enter · or press 1–9 · Esc cancel</p>
        <div className="lot-grid" role="listbox">
          {candidates.map((lot, i) => {
            const isFifo = fifoRecommendation?.id === lot.id;
            const sale = lot.saleRate || lot.mrp;
            return (
              <button
                key={lot.id}
                type="button"
                role="option"
                aria-selected={i === index}
                className={`lot-card ${isFifo ? 'lot-card--fifo' : ''} ${i === index ? 'is-active' : ''}`}
                onMouseEnter={() => setIndex(i)}
                onClick={() => onSelect(lot)}
              >
                {isFifo && <span className="fifo-tag">Suggested</span>}
                <span className="lot-card__mrp">
                  {i < 9 ? `${i + 1}. ` : ''}MRP ₹{lot.mrp.toFixed(2)}
                </span>
                <span className="lot-card__batch">Sale ₹{sale.toFixed(2)}</span>
                <span className="lot-card__qty">Stock: {lot.quantityOnHand}</span>
              </button>
            );
          })}
        </div>
        <button type="button" className="btn btn--secondary" onClick={onCancel}>
          Cancel · Esc
        </button>
      </div>
    </div>
  );
}
