import type { ReactNode } from 'react';
import type { MartModule } from '../types';

const SIZE = 16;

function Svg({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}): JSX.Element {
  return (
    <svg
      className="mart-nav-icon"
      width={SIZE}
      height={SIZE}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <title>{label}</title>
      {children}
    </svg>
  );
}

export function NavIcon({ module }: { module: MartModule | 'more' }): JSX.Element {
  switch (module) {
    case 'dashboard':
      return (
        <Svg label="Dashboard">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </Svg>
      );
    case 'billing':
      return (
        <Svg label="Billing">
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M9 8h6M9 12h6M9 16h4" />
        </Svg>
      );
    case 'customers':
      return (
        <Svg label="Customers">
          <circle cx="9" cy="8" r="3.2" />
          <path d="M3.5 19c1.2-3.2 3.2-4.8 5.5-4.8S13.3 15.8 14.5 19" />
          <circle cx="17" cy="9" r="2.4" />
          <path d="M15.2 19c.6-1.8 1.6-2.8 2.8-2.8 1.1 0 2 .7 2.6 2" />
        </Svg>
      );
    case 'suppliers':
      return (
        <Svg label="Suppliers">
          <path d="M3 17V8.5L12 4l9 4.5V17" />
          <path d="M7 17v-5h10v5" />
          <path d="M3 17h18" />
        </Svg>
      );
    case 'purchases':
      return (
        <Svg label="Purchases">
          <path d="M4 7h2l2.2 9.2a2 2 0 0 0 2 1.5h7.4a2 2 0 0 0 2-1.5L21 9H8" />
          <circle cx="10" cy="20" r="1.4" />
          <circle cx="18" cy="20" r="1.4" />
        </Svg>
      );
    case 'expenses':
      return (
        <Svg label="Expenses">
          <rect x="3" y="6" width="18" height="13" rx="2" />
          <path d="M3 10h18" />
          <path d="M8 14h3M15 14h3" />
        </Svg>
      );
    case 'stock':
      return (
        <Svg label="Stock">
          <path d="M4 8l8-4 8 4-8 4-8-4z" />
          <path d="M4 12l8 4 8-4" />
          <path d="M4 16l8 4 8-4" />
        </Svg>
      );
    case 'packing':
      return (
        <Svg label="Packing">
          <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
          <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
        </Svg>
      );
    case 'products':
      return (
        <Svg label="Products">
          <path d="M5 8h14l-1.2 11.2A2 2 0 0 1 15.8 21H8.2a2 2 0 0 1-2-1.8L5 8z" />
          <path d="M9 8V6.5A3 3 0 0 1 12 3.5 3 3 0 0 1 15 6.5V8" />
        </Svg>
      );
    case 'deadStock':
      return (
        <Svg label="Unused items">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M8 12h8M12 8v8" transform="rotate(45 12 12)" />
        </Svg>
      );
    case 'sales':
      return (
        <Svg label="Sales">
          <path d="M4 17l5-5 3.5 3.5L20 7" />
          <path d="M14 7h6v6" />
        </Svg>
      );
    case 'reports':
      return (
        <Svg label="Reports">
          <path d="M5 19V10M10 19V5M15 19v-7M20 19V8" />
        </Svg>
      );
    case 'expiry':
      return (
        <Svg label="Expiry">
          <circle cx="12" cy="13" r="7.5" />
          <path d="M12 9.5v4l2.5 1.5" />
          <path d="M9 4h6" />
        </Svg>
      );
    case 'support':
      return (
        <Svg label="Support">
          <path d="M6 10a6 6 0 0 1 12 0v2a3 3 0 0 1-3 3h-1" />
          <path d="M6 12v1a2 2 0 0 0 2 2h1" />
          <path d="M11 18h2a2 2 0 0 1 2 2v0" />
        </Svg>
      );
    case 'printers':
      return (
        <Svg label="Printers">
          <path d="M7 9V4h10v5" />
          <rect x="5" y="9" width="14" height="8" rx="2" />
          <path d="M8 17h8v3H8z" />
          <circle cx="16.5" cy="12.5" r="0.8" fill="currentColor" stroke="none" />
        </Svg>
      );
    case 'downloads':
      return (
        <Svg label="POS Downloads">
          <path d="M12 3v12" />
          <path d="M7 10l5 5 5-5" />
          <path d="M5 19h14" />
        </Svg>
      );
    case 'help':
      return (
        <Svg label="Help">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M9.6 9.2a2.5 2.5 0 1 1 3.6 2.2c-.8.5-1.2 1-1.2 2.1" />
          <circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" />
        </Svg>
      );
    case 'whatsapp':
      return (
        <Svg label="WhatsApp">
          <path d="M5 19l1.4-4A7.5 7.5 0 1 1 12 19.5H7z" />
          <path d="M9 11c.4 1.6 1.8 3 3.4 3.4M14.5 9.5 15 11" />
        </Svg>
      );
    case 'more':
      return (
        <Svg label="More">
          <circle cx="6" cy="12" r="1.3" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
          <circle cx="18" cy="12" r="1.3" fill="currentColor" stroke="none" />
        </Svg>
      );
    default:
      return (
        <Svg label="Module">
          <circle cx="12" cy="12" r="7" />
        </Svg>
      );
  }
}
