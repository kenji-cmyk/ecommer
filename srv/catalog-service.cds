using {cmna.ruway as db} from '../db/schema';

service CatalogService {
  entity Looks     as
    projection on db.Looks {
      *,
      items : redirected to LookItems
    }
    excluding {
      createdAt,
      createdBy,
      modifiedAt,
      modifiedBy
    };

  entity LookItems as
    projection on db.LookItems {
      *,
      look    : redirected to Looks,
      product : redirected to Products
    }
    excluding {
      createdAt,
      createdBy,
      modifiedAt,
      modifiedBy
    };

  entity Products  as
    projection on db.Products {
      *,
      variants : redirected to Variants
    }
    excluding {
      createdAt,
      createdBy,
      modifiedAt,
      modifiedBy
    };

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

annotate CatalogService with @(
  path    : '/odata/v4/catalog',
  requires: 'any'
);

annotate CatalogService.Looks with @(
  readonly,
  cds.redirection.target: true
);

annotate CatalogService.LookItems with @(
  readonly,
  cds.redirection.target: true
);

annotate CatalogService.Products with @(
  readonly,
  cds.redirection.target: true
);

annotate CatalogService.Variants with @(
  readonly,
  cds.redirection.target: true
);
