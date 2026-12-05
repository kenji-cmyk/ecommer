using {cmna.ruway as db} from '../db/commerce';

@path    : '/odata/v4/shop'
@requires: 'User'
service ShopService {
  type CartItem {
    id       : String(20);
    quantity : Integer;
  }

  @readonly  @restrict: [
    {
      grant: 'READ',
      to   : 'User',
      where: 'owner = $user'
    },
    {
      grant: 'READ',
      to   : 'Admin'
    }
  ]
  entity Activity as projection on db.Purchases;

  @readonly  @restrict: [
    {
      grant: 'READ',
      to   : 'User',
      where: 'purchase.owner = $user'
    },
    {
      grant: 'READ',
      to   : 'Admin'
    }
  ]
  entity Items    as projection on db.PurchaseItems;

  @readonly  @restrict: [
    {
      grant: 'READ',
      to   : 'User',
      where: 'owner = $user'
    },
    {
      grant: 'READ',
      to   : 'Admin'
    }
  ]
  entity Ledger   as projection on db.WalletEntries;

  type CheckoutQuote {
    totalCents     : Integer64;
    depositCents   : Integer64;
    depositPercent : Integer;
  }

  function balance()                                                                               returns Integer64;
  action   quote(items: many CartItem)                                                             returns Integer64;
  action   checkoutQuote(items: many CartItem)                                                     returns CheckoutQuote;
  action   checkout(ID: UUID, items: many CartItem, expectedCents: Integer64, paymentPlan: String) returns UUID;
  action   deposit(ID: UUID, cents: Integer64)                                                     returns UUID;
  action   requestPayment(ID: UUID, orderID: UUID, mode: String)                                   returns UUID;
  action   requestRefund(ID: UUID, orderID: UUID, reason: String)                                  returns UUID;
  action   cancelOrder(ID: UUID)                                                                   returns UUID;

  @requires: 'Admin'
  action   processActivity(ID: UUID, decision: String)                                             returns UUID;
}
