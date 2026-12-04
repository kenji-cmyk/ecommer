using {runway as db} from '../db/schema';
using {
  runway.ProductStock     as ProductStockView,
  runway.VariantStock     as VariantStockView,
  runway.InventorySummary as InventorySummaryView
} from '../db/views';

@path: '/odata/v4/catalog'
service CatalogService {
  @readonly
  entity Looks     as projection on db.Looks;

  @readonly
  entity LookItems as projection on db.LookItems;

  @readonly
  entity Products  as projection on db.Products;

  @readonly
  entity Variants  as
    projection on db.Variants {
      ID,
      product,
      position,
      size,
      case
        when stock > 0
             then true
        else false
      end as available : Boolean
    };
}

@path: '/odata/v4/inventory'
service InventoryService {
  @readonly
  entity ProductStock as projection on ProductStockView;

  @readonly
  entity VariantStock as projection on VariantStockView;

  @readonly
  entity Summary      as projection on InventorySummaryView;
}
