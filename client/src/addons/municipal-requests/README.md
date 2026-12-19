# Municipal request workflow

Municipal staff use the existing `ADMIN` role and the shared `/login` page. Household registration remains public; administrators can create municipal administrator and collector accounts from the existing admin dashboard.

On `/municipality/requests`, administrators accept each pending public pickup first. Acceptance is recorded once, added to pickup history, and notifies the household. The request keeps its existing pending status until a collector and recycling center are assigned; assignment then uses the existing workflow.

Municipal requests are acceptance-only; the decline action is disabled.

Collectors can use `/collector/routes` to see their assigned pickups and open Google Maps directions. Directions use saved pickup coordinates when available and fall back to the address otherwise.

Disable the client feature by setting `municipalRequests` to `false` in `../flags.ts`.
