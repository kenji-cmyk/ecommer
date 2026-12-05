using from './annotations/shop-service';
using {cmna.ruway as db} from '../db';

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

  action   requestPayment(ID: UUID,
                          orderID: UUID,
                          mode: String(12) enum {
    deposit;
    full;
    balance;
  })                                                                                                              returns UUID;

  action   requestRefund(ID: UUID, orderID: UUID, reason: String(500))                                            returns UUID;
  action   cancelOrder(ID: UUID)                                                                                  returns UUID;

  action   processActivity(ID: UUID,
                           decision: String(12) enum {
    approve;
    reject;
    refund;
    complete;
  })                                                                                                              returns UUID;
}
