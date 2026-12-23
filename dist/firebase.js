const config = window.WK_FIREBASE_CONFIG;
if (config) {
  try {
    const base='https://www.gstatic.com/firebasejs/13.2.0/';
    const [appSDK, authSDK, dbSDK, fnSDK] = await Promise.all([
      import(base+'firebase-app.js'), import(base+'firebase-auth.js'),
      import(base+'firebase-firestore.js'), import(base+'firebase-functions.js')
    ]);
    const app=appSDK.initializeApp(config), auth=authSDK.getAuth(app), db=dbSDK.getFirestore(app);
    const emulator=window.WC_EMULATOR_HOSTS&&['localhost','127.0.0.1'].includes(location.hostname);
    if(emulator){authSDK.connectAuthEmulator(auth,'http://127.0.0.1:9095',{disableWarnings:true});auth.settings.appVerificationDisabledForTesting=true;dbSDK.connectFirestoreEmulator(db,'127.0.0.1',8085)}
    if(window.WC_APP_CHECK_SITE_KEY&&!emulator){const check=await import(base+'firebase-app-check.js');check.initializeAppCheck(app,{provider:new (window.WC_APP_CHECK_PROVIDER==='v3'?check.ReCaptchaV3Provider:check.ReCaptchaEnterpriseProvider)(window.WC_APP_CHECK_SITE_KEY),isTokenAutoRefreshEnabled:true})}
    const durableSession=await window.WCSession.persistentAuth(authSDK,auth);
    const functions=fnSDK.getFunctions(app,window.WK_FUNCTIONS_REGION||'asia-south1');
    if(emulator)fnSDK.connectFunctionsEmulator(functions,'127.0.0.1',5005);
    let verifier, confirmation,authGeneration=0,alertToken=null;
    const channel=window.WCSession.orderChannel({sdk:dbSDK,db,onOrders:list=>window.WK.receiveOrders(list),onState:state=>window.WK.ordersConnection?.(state),onError:err=>window.WK.cloudError(err)});
    const call=(name,data)=>fnSDK.httpsCallable(functions,name)(data).then(r=>r.data);
    async function enableNotifications(ownerApp){
      if(!window.WKCloud.user)throw Error('Sign in to enable order notifications.');if(ownerApp&&!window.WKCloud.owner)throw Error('Shopkeeper sign-in required.');
      if(!window.WC_PUSH_VAPID_KEY)throw Error('Order notifications are not configured yet.');
      const sdk=await import(base+'firebase-messaging.js');if(!await sdk.isSupported())throw Error('Notifications are unavailable in this browser. Try the installed app in Chrome or Safari.');
      if(await window.WCDeviceState.bounded(Notification.requestPermission(),30000,'Notification permission is still waiting. Allow it in your browser, then try again.')!=='granted')throw Error('Allow notifications in browser settings to receive order updates.');
      const registration=await navigator.serviceWorker.getRegistration('/')||await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});if(!registration.active)await new Promise((resolve,reject)=>{const worker=registration.installing||registration.waiting;if(!worker)return reject(Error('App setup is still loading. Reopen it and try again.'));const timer=setTimeout(()=>reject(Error('App setup timed out. Reopen it and try again.')),30000);worker.addEventListener('statechange',()=>{if(worker.state==='activated'){clearTimeout(timer);resolve()}else if(worker.state==='redundant'){clearTimeout(timer);reject(Error('App setup needs an update. Reopen it and try again.'))}})});
      const uid=window.WKCloud.user.uid,token=await window.WCDeviceState.bounded(sdk.getToken(sdk.getMessaging(app),{vapidKey:window.WC_PUSH_VAPID_KEY,serviceWorkerRegistration:registration}),20000,'Notification setup timed out. Check your connection and try again.');if(uid!==window.WKCloud.user?.uid)throw Error('Your account changed. Please sign in again.');await call(ownerApp?'registerOrderAlerts':'registerCustomerAlerts',{token});try{localStorage.setItem((ownerApp?'wc-alert-device-':'wc-customer-alert-device-')+uid,token)}catch{}return true;
    }
    window.WKCloud={
      user:null,owner:false,durableSession,restoring:true,refreshOrders:()=>channel.refresh(),
      async sendOTP(phone){
        if(!/^\+91[6-9]\d{9}$/.test(phone))throw new Error('Enter a valid Indian mobile number.');
        verifier?.clear();
        verifier=new authSDK.RecaptchaVerifier(auth,'recaptcha',{size:'normal'});
        confirmation=await authSDK.signInWithPhoneNumber(auth,phone,verifier);
      },
      async verifyOTP(code){if(!confirmation)throw new Error('Request an OTP first.');const result=await confirmation.confirm(code);window.WKCloud.user=result.user;const token=await result.user.getIdTokenResult();window.WKCloud.owner=token.claims.shopkeeper===true;window.WK.authChanged();},
      async signOut(){const uid=window.WKCloud.user?.uid;for(const [prefix,endpoint]of [['wc-alert-device-','removeOrderAlerts'],['wc-customer-alert-device-','removeCustomerAlerts']]){const key=prefix+uid;try{const token=localStorage.getItem(key);if(token)await call(endpoint,{token})}catch{console.warn('Notification-device cleanup could not complete.')}finally{try{localStorage.removeItem(key)}catch{}}}await authSDK.signOut(auth);},
      saveProfile: data=>call('saveProfile',data),
      saveStoreSettings: data=>call('saveStoreSettings',data),
      bulkSaveProducts: products=>call('bulkSaveProducts',{products}),
      collectOrderPayment: data=>call('collectOrderPayment',data),
      cancelOrder: id=>call('cancelOrder',{id}),
      proposeOrderChange: data=>call('proposeOrderChange',data),
      respondOrderChange: data=>call('respondOrderChange',data),
      notificationsEnabled:ownerApp=>window.WCDeviceState.notificationsEnabled(window.WKCloud,ownerApp),
      enableOrderAlerts:()=>enableNotifications(true),
      enableCustomerAlerts:()=>enableNotifications(false),
      saveProduct: product=>call('saveProduct',product),
      placeOrder: payload=>call('placeOrder',payload),
      setStatus: (id,status,reason='')=>call('setOrderStatus',{id,status,reason}),
      submitPaymentReference: (id,reference)=>call('submitPaymentReference',{id,reference}),
      managePayment: data=>call('managePayment',data),
      saveAddress: address=>call('saveAddress',address),
      deleteAddress: id=>call('deleteAddress',{id})

    };
    const catalog=window.WCSession.subscriptionGroup(), privateData=window.WCSession.subscriptionGroup();
    let active=false,ordersRunning=false,restoreFailed=false;
    function stopOrders(){if(ordersRunning){channel.stop();ordersRunning=false}}
    function syncOrders(){
      const cloud=window.WKCloud;
      // Staff rely on live new-order alerts even when their dashboard is in the background.
      const staff=window.WK.appRole==='shopkeeper'&&cloud.owner;
      if(cloud.restoring||!cloud.user||(!active&&!staff)){stopOrders();return}
      if(!ordersRunning){channel.start(cloud.user,staff);ordersRunning=true}
    }
    function syncPrivate(){
      privateData.stop();
      const cloud=window.WKCloud,user=cloud.user;
      if(!active||cloud.restoring||!user)return;
      const generation=authGeneration;
      privateData.start(add=>{
        const error=err=>{if(generation===authGeneration)window.WK.cloudError(err)};
        if(window.WK.receiveAddresses)add(guard=>dbSDK.onSnapshot(dbSDK.collection(db,'users',user.uid,'addresses'),guard(snap=>{if(generation===authGeneration)window.WK.receiveAddresses(snap.docs.map(d=>d.data()))}),guard(error)));
        if(window.WK.receiveProfile)add(guard=>dbSDK.onSnapshot(dbSDK.doc(db,'users',user.uid),guard(snap=>{if(generation===authGeneration)window.WK.receiveProfile(snap.exists()?snap.data():null)}),guard(error)));
      });
    }
    window.WCSession.foregroundLifecycle(window,document,foreground=>{
      active=foreground;
      if(active)catalog.start(add=>{
        add(guard=>dbSDK.onSnapshot(dbSDK.collection(db,'products'),guard(snap=>window.WK.receiveProducts(snap.docs.map(d=>d.data()))),guard(err=>window.WK.cloudError(err))));
        add(guard=>dbSDK.onSnapshot(dbSDK.doc(db,'store','config'),guard(snap=>window.WK.receiveStore?.(snap.exists()?snap.data():null)),guard(err=>window.WK.cloudError(err))));
      });else catalog.stop();
      syncPrivate();syncOrders();
      if(active&&restoreFailed&&auth.currentUser)restoreSession(auth.currentUser);
    });
    async function restoreSession(user){
      restoreFailed=false;const generation=++authGeneration;const identityChanged=window.WKCloud.user?.uid!==user?.uid;window.WKCloud.user=user;if(identityChanged)window.WK.authReset?.();stopOrders();window.WKCloud.restoring=true;privateData.stop();window.WK.receiveProfile?.(null);window.WK.receiveOrders([]);window.WK.receiveAddresses?.([]);window.WKCloud.user=user;window.WKCloud.owner=false;
      let isOwner=false;
      if(user){try{const token=await user.getIdTokenResult();isOwner=token.claims.shopkeeper===true}catch(err){if(generation===authGeneration){restoreFailed=true;window.WK.sessionError?.(err);window.WK.cloudError(err)}return}}
      if(generation!==authGeneration)return;
      window.WKCloud.owner=isOwner;window.WKCloud.restoring=false;
      window.WK.authChanged();
      syncOrders();syncPrivate();
    }
    authSDK.onIdTokenChanged(auth,restoreSession);
    window.addEventListener('offline',()=>window.WK.ordersConnection?.('reconnecting'));
    window.WK.cloudReady();
    if(!durableSession)window.WK.sessionError?.(new Error('This browser is blocking saved sign-in. Enable site storage or use the installed app in a normal browser profile.'));

  } catch(error){window.WK.cloudError(error);}
}
