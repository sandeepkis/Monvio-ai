# MONIVO Test Accounts

Run the seed:

```bash
npm run seed:product
```

Admin route requires:

```bash
ADMIN_EMAILS=admin@monivo.test npm run start:prod
```

## Admin

- URL: `/admin/`
- Email: `admin@monivo.test`
- Password: `MonivoAdmin123!`

## Normal Premium User

- URL: `/`
- Email: `sam.user@monivo.test`
- Password: `MonivoUser123!`
- Data: Premium annual subscription, income, budget, streak, and spending entries.

## Team Admin

- URL: `/teams.html`
- Email: `team.admin@monivo.test`
- Password: `TeamAdmin123!`
- Team: `Nimbus Finance Group`
- Seats: `7`
- Expected dashboard: 2 active members, 2 pending invites, 4 used seats, 3 remaining seats.

## Active Team Members

- Email: `maya.member@monivo.test`
- Password: `TeamMember123!`
- Expected team status: active, streak 9.

- Email: `ravi.member@monivo.test`
- Password: `TeamMember123!`
- Expected team status: active, streak 4.

## Pending Invites

- `pending.one@monivo.test`
- `pending.two@monivo.test`

These pending emails intentionally do not have accounts yet. Sign up with either same email to test invite acceptance.





# <div id="paypal-button-container-P-6H106096A2873034ANMP3GSY"></div>
# <script src="https://www.paypal.com/sdk/js?client-id=BAAwJdD7-9C72l__89BpKioiWlLLQxfjZaF5f3aAnXY9n_Kn0dDh7DVlrAaRDH_Y_qrY0BpnOsQ6I16j20&vault=true&intent=subscription" data-sdk-integration-source="button-factory"></script>
# <script>
#   paypal.Buttons({
#       style: {
#           shape: 'rect',
#           color: 'gold',
#           layout: 'vertical',
#           label: 'subscribe'
#       },
#       createSubscription: function(data, actions) {
#         return actions.subscription.create({
#           /* Creates the subscription */
#           plan_id: 'P-6H106096A2873034ANMP3GSY'
#         });
#       },
#       onApprove: function(data, actions) {
#         alert(data.subscriptionID); // You can add optional success message for the subscriber here
#       }
#   }).render('#paypal-button-container-P-6H106096A2873034ANMP3GSY'); // Renders the PayPal button
<!-- # </script>

<div id="paypal-button-container-P-6W353329GM245023GNMP3IOY"></div>
<script src="https://www.paypal.com/sdk/js?client-id=BAAwJdD7-9C72l__89BpKioiWlLLQxfjZaF5f3aAnXY9n_Kn0dDh7DVlrAaRDH_Y_qrY0BpnOsQ6I16j20&vault=true&intent=subscription" data-sdk-integration-source="button-factory"></script>
<script>
  paypal.Buttons({
      style: {
          shape: 'rect',
          color: 'gold',
          layout: 'vertical',
          label: 'subscribe'
      },
      createSubscription: function(data, actions) {
        return actions.subscription.create({
          /* Creates the subscription */
          plan_id: 'P-6W353329GM245023GNMP3IOY'
        });
      },
      onApprove: function(data, actions) {
        alert(data.subscriptionID); // You can add optional success message for the subscriber here
      }
  }).render('#paypal-button-container-P-6W353329GM245023GNMP3IOY'); // Renders the PayPal button
</script>

<div id="paypal-button-container-P-6YA7840628156262JNMP3JJI"></div>
<script src="https://www.paypal.com/sdk/js?client-id=BAAwJdD7-9C72l__89BpKioiWlLLQxfjZaF5f3aAnXY9n_Kn0dDh7DVlrAaRDH_Y_qrY0BpnOsQ6I16j20&vault=true&intent=subscription" data-sdk-integration-source="button-factory"></script>
<script>
  paypal.Buttons({
      style: {
          shape: 'rect',
          color: 'gold',
          layout: 'vertical',
          label: 'subscribe'
      },
      createSubscription: function(data, actions) {
        return actions.subscription.create({
          /* Creates the subscription */
          plan_id: 'P-6YA7840628156262JNMP3JJI'
        });
      },
      onApprove: function(data, actions) {
        alert(data.subscriptionID); // You can add optional success message for the subscriber here
      }
  }).render('#paypal-button-container-P-6YA7840628156262JNMP3JJI'); // Renders the PayPal button
</script>


<div id="paypal-button-container-P-7VR07382NH070201XNMP3NNI"></div>
<script src="https://www.paypal.com/sdk/js?client-id=BAAwJdD7-9C72l__89BpKioiWlLLQxfjZaF5f3aAnXY9n_Kn0dDh7DVlrAaRDH_Y_qrY0BpnOsQ6I16j20&vault=true&intent=subscription" data-sdk-integration-source="button-factory"></script>
<script>
  paypal.Buttons({
      style: {
          shape: 'rect',
          color: 'gold',
          layout: 'vertical',
          label: 'subscribe'
      },
      createSubscription: function(data, actions) {
        return actions.subscription.create({
          /* Creates the subscription */
          plan_id: 'P-7VR07382NH070201XNMP3NNI'
        });
      },
      onApprove: function(data, actions) {
        alert(data.subscriptionID); // You can add optional success message for the subscriber here
      }
  }).render('#paypal-button-container-P-7VR07382NH070201XNMP3NNI'); // Renders the PayPal button
</script>

<div id="paypal-button-container-P-0PJ347576S836741PNMP3N5A"></div>
<script src="https://www.paypal.com/sdk/js?client-id=BAAwJdD7-9C72l__89BpKioiWlLLQxfjZaF5f3aAnXY9n_Kn0dDh7DVlrAaRDH_Y_qrY0BpnOsQ6I16j20&vault=true&intent=subscription" data-sdk-integration-source="button-factory"></script>
<script>
  paypal.Buttons({
      style: {
          shape: 'rect',
          color: 'gold',
          layout: 'vertical',
          label: 'subscribe'
      },
      createSubscription: function(data, actions) {
        return actions.subscription.create({
          /* Creates the subscription */
          plan_id: 'P-0PJ347576S836741PNMP3N5A'
        });
      },
      onApprove: function(data, actions) {
        alert(data.subscriptionID); // You can add optional success message for the subscriber here
      }
  }).render('#paypal-button-container-P-0PJ347576S836741PNMP3N5A'); // Renders the PayPal button
</script>

<div id="paypal-button-container-P-88V0775803114110SNMP3POA"></div>
<script src="https://www.paypal.com/sdk/js?client-id=BAAwJdD7-9C72l__89BpKioiWlLLQxfjZaF5f3aAnXY9n_Kn0dDh7DVlrAaRDH_Y_qrY0BpnOsQ6I16j20&vault=true&intent=subscription" data-sdk-integration-source="button-factory"></script>
<script>
  paypal.Buttons({
      style: {
          shape: 'rect',
          color: 'gold',
          layout: 'vertical',
          label: 'subscribe'
      },
      createSubscription: function(data, actions) {
        return actions.subscription.create({
          /* Creates the subscription */
          plan_id: 'P-88V0775803114110SNMP3POA'
        });
      },
      onApprove: function(data, actions) {
        alert(data.subscriptionID); // You can add optional success message for the subscriber here
      }
  }).render('#paypal-button-container-P-88V0775803114110SNMP3POA'); // Renders the PayPal button
</script>


<div id="paypal-button-container-P-0PB16479M46509932NMP3P6Y"></div>
<script src="https://www.paypal.com/sdk/js?client-id=BAAwJdD7-9C72l__89BpKioiWlLLQxfjZaF5f3aAnXY9n_Kn0dDh7DVlrAaRDH_Y_qrY0BpnOsQ6I16j20&vault=true&intent=subscription" data-sdk-integration-source="button-factory"></script>
<script>
  paypal.Buttons({
      style: {
          shape: 'rect',
          color: 'gold',
          layout: 'vertical',
          label: 'subscribe'
      },
      createSubscription: function(data, actions) {
        return actions.subscription.create({
          /* Creates the subscription */
          plan_id: 'P-0PB16479M46509932NMP3P6Y'
        });
      },
      onApprove: function(data, actions) {
        alert(data.subscriptionID); // You can add optional success message for the subscriber here
      }
  }).render('#paypal-button-container-P-0PB16479M46509932NMP3P6Y'); // Renders the PayPal button
</script>

<div id="paypal-button-container-P-14304884R33569533NMP3RAA"></div>
<script src="https://www.paypal.com/sdk/js?client-id=BAAwJdD7-9C72l__89BpKioiWlLLQxfjZaF5f3aAnXY9n_Kn0dDh7DVlrAaRDH_Y_qrY0BpnOsQ6I16j20&vault=true&intent=subscription" data-sdk-integration-source="button-factory"></script>
<script>
  paypal.Buttons({
      style: {
          shape: 'rect',
          color: 'gold',
          layout: 'vertical',
          label: 'subscribe'
      },
      createSubscription: function(data, actions) {
        return actions.subscription.create({
          /* Creates the subscription */
          plan_id: 'P-14304884R33569533NMP3RAA'
        });
      },
      onApprove: function(data, actions) {
        alert(data.subscriptionID); // You can add optional success message for the subscriber here
      }
  }).render('#paypal-button-container-P-14304884R33569533NMP3RAA'); // Renders the PayPal button
</script> -->