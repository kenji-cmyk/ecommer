using {InventoryService} from '../inventory-service';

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
