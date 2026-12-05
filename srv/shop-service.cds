using {cmna.ruway as db} from '../db/schema';

service ShopService {
  type CartItem {
    id       : String(20);
    quantity : db.Quantity;
  }

  type CheckoutQuote {
    totalCents     : Integer64;
    depositCents   : Integer64;
    depositPercent : Integer;
  }

  entity Activity as
    projection on db.Purchases
    excluding {
      requestHash
    };

  entity Items    as projection on db.PurchaseItems;
  entity Ledger   as projection on db.WalletEntries;

  function balance()                                                                                              returns Integer64;
  action   quote(items: many CartItem)                                                                            returns Integer64;
  action   checkoutQuote(items: many CartItem)                                                                    returns CheckoutQuote;
  action   checkout(ID: UUID, items: many CartItem, expectedCents: db.PositiveCents, paymentPlan: db.PaymentPlan) returns UUID;
  action   deposit(ID: UUID, cents: db.TopUpCents)                                                                returns UUID;
  action   requestPayment(ID: UUID, orderID: UUID, mode: db.PaymentMode)                                          returns UUID;
  action   requestRefund(ID: UUID, orderID: UUID, reason: String(500))                                            returns UUID;
  action   cancelOrder(ID: UUID)                                                                                  returns UUID;
  action   processActivity(ID: UUID, decision: db.PaymentDecision)                                                returns UUID;
}

annotate ShopService with @(
  path    : '/odata/v4/shop',
  requires: 'User'
);

annotate ShopService.Activity with @(
  readonly,
  restrict: [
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
);

annotate ShopService.Items with @(
  readonly,
  restrict: [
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
);

annotate ShopService.Ledger with @(
  readonly,
  restrict: [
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
);

annotate ShopService.CartItem with {
  id       @mandatory;
  quantity @mandatory;
};

annotate ShopService.quote(items @mandatory );
annotate ShopService.checkoutQuote(items @mandatory );
annotate ShopService.checkout(ID  @mandatory,  items  @mandatory,  expectedCents  @mandatory  );
annotate ShopService.deposit(ID  @mandatory,  cents  @mandatory  );
annotate ShopService.requestPayment(ID  @mandatory,  orderID  @mandatory,  mode  @mandatory  );
annotate ShopService.requestRefund(ID  @mandatory,  orderID  @mandatory,  reason  @mandatory  );
annotate ShopService.cancelOrder(ID @mandatory );
annotate ShopService.processActivity with @requires: 'Admin';
annotate ShopService.processActivity(ID  @mandatory,  decision  @mandatory  );
