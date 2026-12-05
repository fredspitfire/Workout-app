import { loadDashboard, dashboardActions } from '#lib/server/views/dashboard.ts';
import type { PageServerLoad, Actions } from './$types';

export const load: PageServerLoad = () => loadDashboard();
export const actions: Actions = dashboardActions;
