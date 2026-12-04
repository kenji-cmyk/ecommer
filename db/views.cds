namespace cmna.ruway;

using {cmna.ruway as model} from './schema';

@cds.redirection.target: false
view VariantStock as
  select from model.Variants {
    key ID,
        product.ID   as product_ID,
        product.name as productName,
        size,
        position,
        stock
  };

@cds.redirection.target: false
view ProductStock as
  select from model.Products as p
  left join model.Variants as v
    on v.product.ID = p.ID
  {
    key p.ID,
        p.name,
        p.image,
        p.category,
        count(v.ID) as variantCount  : Integer,
        coalesce(
          sum(v.stock), 0
        )           as totalUnits    : Integer,
        sum(case
              when v.stock <= 5
                   then 1
              else 0
            end)    as lowStockCount : Integer
  }
  group by
    p.ID,
    p.name,
    p.image,
    p.category;

@cds.redirection.target: false
view InventorySummary as
  select from ProductStock {
    key 1         as ID            : Integer,
        count(ID) as productCount  : Integer,
        coalesce(
          sum(variantCount), 0
        )         as variantCount  : Integer,
        coalesce(
          sum(totalUnits), 0
        )         as totalUnits    : Integer,
        coalesce(
          sum(lowStockCount), 0
        )         as lowStockCount : Integer
  };
