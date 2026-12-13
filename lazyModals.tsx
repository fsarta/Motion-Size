import React, { Suspense, type ComponentProps } from 'react';
import { ComponentDatasheetModal as DatasheetLazy, MODAL_COMPONENTS, type AnyModalProps } from './modalRegistry';
import type { CatalogExplorerModal as CatalogExplorerBase } from './components/modals/CatalogExplorerModal';
import type { ComponentDatasheetModal as DatasheetBase } from './components/modals/ComponentDatasheetModal';

/* Suspense-ready lazy modal wrappers for direct use inside forms.
 * Same component names as the eager imports, so a form only switches
 * its import path — and the heavyweight modal (plus the vendor
 * catalogs it pulls in) stays out of statically-imported chunks. */

const CatalogExplorerLazyBase = MODAL_COMPONENTS.catalog;

export const CatalogExplorerModal: React.FC<ComponentProps<typeof CatalogExplorerBase>> = (props) => (
  <Suspense fallback={null}>
    <CatalogExplorerLazyBase {...(props as unknown as AnyModalProps)} />
  </Suspense>
);

export const ComponentDatasheetModal: React.FC<ComponentProps<typeof DatasheetBase>> = (props) => (
  <Suspense fallback={null}>
    <DatasheetLazy {...(props as unknown as AnyModalProps)} />
  </Suspense>
);
