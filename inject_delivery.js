const fs = require('fs');
let c = fs.readFileSync('js/app.js', 'utf8');

const methods = `
  /** Called by delivery.html - no admin role needed */
  async deliverOrder(id) {
    if (!this.isFirebase) throw new Error('Firebase not connected');
    return this.db.collection('orders').doc(id).update({
      status:        'delivered',
      paymentStatus: 'paid',
      deliveredAt:   firebase.firestore.Timestamp.now(),
      updatedAt:     firebase.firestore.Timestamp.now()
    });
  }

  /** Real-time feed of shipped orders for delivery guy */
  getShippedOrders(callback) {
    if (!this.isFirebase) { callback([]); return; }
    const unsub = this.db.collection('orders')
      .where('status', '==', 'shipped')
      .onSnapshot(
        snap => { callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))); },
        err  => { console.error('Delivery orders:', err); callback([]); }
      );
    this._listeners.push(unsub);
  }

`;

c = c.replace('  async deleteStore(storeId)', methods + '  async deleteStore(storeId)');
fs.writeFileSync('js/app.js', c, 'utf8');
console.log('Done - delivery methods injected');
