#!/usr/bin/env bash
set -euo pipefail
BT="$ANDROID_HOME/build-tools/35.0.0"
J="$ANDROID_HOME/platforms/android-35/android.jar"
mkdir -p res/drawable res/values classes dex out
cat >AndroidManifest.xml <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.gestarlink.magodotempo" android:versionName="0.3.0" android:versionCode="3">
<uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35"/>
<uses-permission android:name="android.permission.INTERNET"/>
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION"/>
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION"/>
<queries><intent><action android:name="android.intent.action.TTS_SERVICE"/></intent></queries>
<application android:label="Mago do Tempo" android:icon="@drawable/icon" android:allowBackup="false" android:usesCleartextTraffic="false" android:theme="@android:style/Theme.Material.Light.NoActionBar">
<activity android:name=".Main" android:exported="true" android:configChanges="screenSize|orientation|keyboardHidden"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity>
</application></manifest>
XML
cat >res/drawable/icon.xml <<'XML'
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
<path android:fillColor="#5135DC" android:pathData="M0,0H108V108H0Z"/>
<path android:fillColor="#FFDE56" android:pathData="M66,22a18,18 0,1 1,-0.1,0Z"/>
<path android:fillColor="#FFFFFF" android:pathData="M34,77a14,14 0,0 1,-1,-28a20,20 0,0 1,38,2a13,13 0,0 1,1,26Z"/>
</vector>
XML
cat >Main.java <<'JAVA'
package com.gestarlink.magodotempo;
import android.app.*;import android.os.*;import android.content.*;import android.net.*;import android.webkit.*;import android.speech.tts.*;import android.view.*;import java.util.*;
public class Main extends Activity {
 static final String SITE="https://mago-do-tempo.gestarlink.workers.dev";
 WebView w;TextToSpeech t;boolean ready;boolean initialized;String pending,origin;GeolocationPermissions.Callback geo;
 public void onCreate(Bundle b){
 super.onCreate(b);w=new WebView(this);setContentView(w);
 w.setOnApplyWindowInsetsListener((v,i)->{v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;});
 WebSettings s=w.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setGeolocationEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMediaPlaybackRequiresUserGesture(false);
 t=new TextToSpeech(this,status->{if(status==0&&t.setLanguage(new Locale("pt","BR"))>=0){
 for(Voice v:t.getVoices())if(v.getLocale().toString().equals("pt_BR")&&!v.isNetworkConnectionRequired()&&v.getName().contains("pt-br-x-pte")){t.setVoice(v);break;}
 t.setPitch(.79f);t.setSpeechRate(.88f);ready=true;
 t.setOnUtteranceProgressListener(new UtteranceProgressListener(){
 public void onStart(String id){event(id,1);}public void onDone(String id){event(id,0);}public void onError(String id){event(id,-1);}});
 }initialized=true;if(pending!=null){String p=pending;pending=null;if(ready)say(p);else event(p.split(":")[0],-1);}});
 w.setWebViewClient(new WebViewClient(){
 public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){
 String u=req.getUrl().toString();if(u.equals(SITE+"/"))return false;
 if(req.isForMainFrame()&&u.startsWith("https://"))try{startActivity(new Intent(Intent.ACTION_VIEW,req.getUrl()));}catch(Exception ignored){}return true;}
 public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError e){if(req.isForMainFrame())new AlertDialog.Builder(Main.this).setMessage("Confira sua conexão.").setPositiveButton("Tentar de novo",(a,b)->w.loadUrl(SITE+"/")).show();}
 });
 w.setWebChromeClient(new WebChromeClient(){
 public void onGeolocationPermissionsShowPrompt(String o,GeolocationPermissions.Callback c){
 if(!o.equals(SITE)&&!o.equals(SITE+"/")){c.invoke(o,false,false);return;}
 if(allowed()){c.invoke(o,true,false);return;}geo=c;origin=o;requestPermissions(new String[]{"android.permission.ACCESS_COARSE_LOCATION","android.permission.ACCESS_FINE_LOCATION"},7);}
 });
 w.addJavascriptInterface(new Object(){
 @JavascriptInterface public void speak(String a){runOnUiThread(()->say(a));}
 @JavascriptInterface public void stop(){runOnUiThread(()->{pending=null;t.stop();});}
 @JavascriptInterface public int version(){return 3;}
 },"MagoAndroid");w.loadUrl(SITE+"/");
 }
 boolean allowed(){return checkSelfPermission("android.permission.ACCESS_COARSE_LOCATION")==0;}
 public void onRequestPermissionsResult(int n,String[] p,int[] a){super.onRequestPermissionsResult(n,p,a);if(n==7&&geo!=null){geo.invoke(origin,allowed(),false);geo=null;}}
 void say(String a){if(!a.matches("[0-9]+:.{1,600}"))return;if(!ready){if(initialized)event(a.split(":")[0],-1);else pending=a;return;}int i=a.indexOf(':');String id=a.substring(0,i);if(t.speak(a.substring(i+1),TextToSpeech.QUEUE_FLUSH,null,id)<0)event(id,-1);}
 void event(String id,int state){if(id.matches("[0-9]+"))runOnUiThread(()->w.evaluateJavascript("window.magoEvent?.("+id+","+state+")",null));}
 protected void onDestroy(){t.shutdown();w.destroy();super.onDestroy();}
}
JAVA
"$BT/aapt2" compile --dir res -o res.zip
"$BT/aapt2" link -I "$J" --manifest AndroidManifest.xml -o app.apk res.zip
javac -source 8 -target 8 -cp "$J" -d classes Main.java
"$BT/d8" --lib "$J" --min-api 26 --output dex classes/com/gestarlink/magodotempo/*.class
zip -j app.apk dex/classes.dex
"$BT/zipalign" -f 4 app.apk out/base.apk
cp "$BT/lib/apksigner.jar" out/
