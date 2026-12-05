using {cmna.ruway as db} from '../db/schema';
using {cmna.ruway as reporting} from '../db/views';

@path    : '/odata/v4/catalog'
@requires: 'any'
service CatalogService {
  @readonly
  @cds.redirection.target: true
  entity Looks     as
    projection on db.Looks {
      *,
      items : redirected to LookItems
    };

  @readonly
  @cds.redirection.target: true
  entity LookItems as
    projection on db.LookItems {
      *,
      look    : redirected to Looks,
      product : redirected to Products
    };

  @readonly
  @cds.redirection.target: true
  entity Products  as
    projection on db.Products {
      *,
      variants : redirected to Variants
    };

  @readonly
  @cds.redirection.target: true
  entity Variants  as
    projection on db.Variants {
      ID,
      product          : redirected to Products,
      position,
      size,
      case
        when stock > 0
             then true
        else false
      end as available : Boolean
    };
}

@path    : '/odata/v4/inventory'
@requires: 'Admin'
service InventoryService {
  @readonly
  @cds.redirection.target: false
  entity ProductStock as projection on reporting.ProductStock;

  @readonly
  @cds.redirection.target: false
  entity VariantStock as projection on reporting.VariantStock;

  @readonly
  @cds.redirection.target: false
  entity Summary      as projection on reporting.InventorySummary;
}
