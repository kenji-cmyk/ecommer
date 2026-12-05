using from './annotations/inventory-service';
using {cmna.ruway as reporting} from '../db';

service InventoryService {
  entity ProductStock as projection on reporting.ProductStock;
  entity VariantStock as projection on reporting.VariantStock;
  entity Summary      as projection on reporting.InventorySummary;
}
