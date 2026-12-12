import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { buildPickerOptions, type PickerOption } from '../purchaseUtils';
import type { MartProduct, MartStockRow } from '../types';

interface Props {
  id: string;
  products: MartProduct[];
  stockRows: MartStockRow[];
  priceIndex: Map<string, number[]>;
  query: string;
  onQueryChange: (query: string) => void;
  onPick: (option: PickerOption) => void;
  /** One dropdown row per (MRP, cost) lot of a product. */
  combos?: boolean;
  /** Add a "+ New product" row at the bottom of the list. */
  allowNew?: boolean;
  /** Only lots that still have units (purchase return). */
  inStockOnly?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  inputRef?: RefObject<HTMLInputElement>;
  disabled?: boolean;
  /** Label above the textbox (same idea as the scan bar on the sale screen). */
  label?: string;
  /** Text of the button that picks the highlighted row. */
  addLabel?: string;
}

/** Single search box + keyboard-driven dropdown, same feel as the sale billing screen. */
export function ProductPicker({
  id,
  products,
  stockRows,
  priceIndex,
  query,
  onQueryChange,
  onPick,
  combos = false,
  allowNew = false,
  inStockOnly = false,
  placeholder = 'Search product — name, SKU, barcode or price (e.g. scooter 250)',
  autoFocus,
  inputRef,
  disabled,
  label = 'Find product',
  addLabel = 'Add',
}: Props): JSX.Element {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);

  const options = useMemo(
    () => buildPickerOptions(products, stockRows, priceIndex, query, { combos, allowNew, inStockOnly }),
    [products, stockRows, priceIndex, query, combos, allowNew, inStockOnly],
  );

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(
    () => () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({
      block: 'nearest',
    });
  }, [active, open, options.length]);

  const listOpen = open && options.length > 0;
  const listId = `${id}-list`;

  const choose = (option: PickerOption): void => {
    setOpen(false);
    onPick(option);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (options.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) setOpen(true);
      else setActive((i) => Math.min(options.length - 1, i + 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
      return;
    }
    if (event.key === 'Enter' && listOpen) {
      event.preventDefault();
      const option = options[active] ?? options[0];
      if (option) choose(option);
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    }
  };

  const localInputRef = useRef<HTMLInputElement>(null);
  const setInputRef = (el: HTMLInputElement | null): void => {
    (localInputRef as { current: HTMLInputElement | null }).current = el;
    if (inputRef) (inputRef as { current: HTMLInputElement | null }).current = el;
  };

  const onAdd = (): void => {
    const option = options[active] ?? options[0];
    if (option) choose(option);
    else localInputRef.current?.focus();
  };

  const showEmpty = open && query.trim().length > 0 && options.length === 0;

  return (
    <div className="purchases-finder">
      <label className="purchases-finder__label" htmlFor={id}>
        {label}
      </label>
      <div className="purchases-finder__row">
    <div className="purchases-picker">
      <input
        id={id}
        ref={setInputRef}
        className="mart-input purchases-picker__input"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={listOpen}
        aria-controls={listId}
        aria-activedescendant={listOpen ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        placeholder={placeholder}
        value={query}
        onChange={(e) => {
          onQueryChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          if (closeTimer.current) window.clearTimeout(closeTimer.current);
          if (query.trim()) setOpen(true);
        }}
        onBlur={() => {
          closeTimer.current = window.setTimeout(() => setOpen(false), 150);
        }}
        onKeyDown={onKeyDown}
      />
      {listOpen ? (
        <ul id={listId} ref={listRef} className="purchases-picker__list" role="listbox">
          {options.map((option, index) => (
            <li
              key={option.key}
              id={`${id}-opt-${index}`}
              role="option"
              aria-selected={index === active}
            >
              <button
                type="button"
                tabIndex={-1}
                className={[
                  index === active ? 'is-active' : '',
                  option.type === 'new' ? 'is-new' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(option);
                }}
              >
                <strong>{option.title}</strong>
                <span>{option.subtitle}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : showEmpty ? (
        <ul id={listId} className="purchases-picker__list" role="listbox">
          <li className="purchases-picker__empty" role="option" aria-selected="false">
            No matching product
          </li>
        </ul>
      ) : null}
    </div>
        <button
          type="button"
          className="mart-btn mart-btn--primary purchases-finder__add"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onAdd}
        >
          {addLabel}
        </button>
      </div>
    </div>
  );
}
