using {cmna.ruway as reporting} from '../db/views';

service InventoryService {
  entity ProductStock as projection on reporting.ProductStock;
  entity VariantStock as projection on reporting.VariantStock;
  entity Summary      as projection on reporting.InventorySummary;
}

annotate InventoryService with @(
  path    : '/odata/v4/inventory',
  requires: 'Admin'
);

annotate InventoryService.ProductStock with @(
  readonly,
  cds.redirection.target: false
);

annotate InventoryService.VariantStock with @(
  readonly,
  cds.redirection.target: false
);

annotate InventoryService.Summary with @(
  readonly,
  cds.redirection.target: false
);
