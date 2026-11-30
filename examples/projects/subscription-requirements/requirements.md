# «Orto in Box» weekly subscription

Version 0.3 · draft

## 1. Goal

Launch the weekly subscription to the seasonal vegetable box for the customers who today order one box at a time.

Success metric: increase customer retention.

## 2. Scope

- In: customers with a delivery address in Milan, small and large box, card payment.
- Out of scope in this version: deliveries outside Milan, cash payment, custom boxes.

## 3. Rules

- R1. The subscription renews every week and the card is charged on Monday.
- R2. The user can pause the subscription at any time.
- R3. Pauses must be requested by Thursday to apply from the following week's delivery.
- R4. Long subscriptions get a 10% discount.
- R5. Notifications are sent with Firebase Cloud Messaging.

## 4. User stories

- **US-01** As a customer I want to start the subscription by choosing the box, so I get vegetables every week without ordering them.
  - Given a customer with an address in Milan and a valid card, when they choose the large box and confirm, then the subscription is active, the first delivery is shown with its date and they receive a confirmation email.
  - Given a customer with an address outside Milan, when they try to start the subscription, then they see that delivery is not available in their area and the subscription is not created.
- **US-02** As a customer I want to pause the subscription when I go on holiday, so I do not pay for the weeks I am away.
  - Given an active subscription, when the customer chooses the weeks to pause and confirms, then in those weeks they get no box and are not charged.
- **US-03** As a customer I want to change the size of the box, so I fit it to my family.
  - Given an active subscription, when the customer switches from the small box to the large one before Thursday, then from the following week they get the large box at the large box's price.
- **US-04** As a customer I want to cancel the subscription, so I stop receiving the boxes.

## 5. Non-functional requirements

- NF1. The subscription pages load in less than 2 seconds at the 95th percentile on a 4G connection.
- NF2. The app must be fast and easy to use.
