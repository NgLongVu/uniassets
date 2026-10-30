import { Routes } from '@angular/router';
import { unsavedChangesGuard } from './shared/side-panel';
import { authGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'callback',
    loadComponent: () => import('./features/auth/callback.page').then((m) => m.CallbackPage),
  },
  {
    path: 'workspace',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./features/workspace/workspace.page').then((m) => m.WorkspacePage),
  },
  {
    path: 'users',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./features/users/users.page').then((m) => m.UsersPage),
  },
  {
    path: 'structure',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () =>
      import('./features/operations/structure.page').then((m) => m.StructurePage),
  },
  {
    path: 'assets',
    runGuardsAndResolvers: 'always',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./features/operations/assets.page').then((m) => m.AssetsPage),
  },
  {
    path: 'published-assets',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/operations/published-assets.page').then((m) => m.PublishedAssetsPage),
  },
  {
    path: 'transfers',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () =>
      import('./features/operations/transfers.page').then((m) => m.TransfersPage),
  },
  {
    path: 'tickets',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./features/operations/tickets.page').then((m) => m.TicketsPage),
  },
  {
    path: 'inventories',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () =>
      import('./features/operations/inventories.page').then((m) => m.InventoriesPage),
  },
  {
    path: 'reports',
    canActivate: [authGuard],
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./features/operations/reports.page').then((m) => m.ReportsPage),
  },
  { path: '**', redirectTo: '' },
];
