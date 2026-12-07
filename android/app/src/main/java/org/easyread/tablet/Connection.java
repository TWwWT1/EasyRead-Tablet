package org.easyread.tablet;


import org.json.*;
import javax.net.ssl.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.X509Certificate;
import java.io.*;
import java.util.Locale;

final class Connection {
    final String base,pin,token;
    Connection(String base,String pin,String token) throws Exception {
        URI uri=new URI(base);
        if (!"https".equals(uri.getScheme()) || uri.getHost()==null || uri.getUserInfo()!=null ||
                !uri.getPath().isEmpty() || uri.getQuery()!=null || uri.getFragment()!=null ||
                !uri.getHost().matches("[0-9.]+") || !pin.matches("[0-9a-f]{64}"))
            throw new IOException("配对地址无效");
        InetAddress addr=InetAddress.getByName(uri.getHost());
        if (!addr.isSiteLocalAddress() && !addr.isLoopbackAddress() && !addr.isLinkLocalAddress())
            throw new IOException("请选择局域网内的电脑");
        this.base=base;this.pin=pin;this.token=token;
    }
    HttpsURLConnection open(String path) throws Exception {
        X509TrustManager trust=new X509TrustManager(){
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
            public void checkClientTrusted(X509Certificate[] chain,String auth) throws java.security.cert.CertificateException {throw new java.security.cert.CertificateException();}
            public void checkServerTrusted(X509Certificate[] chain,String auth) throws java.security.cert.CertificateException {
                try {
                    if(chain.length==0)throw new IOException();
                    chain[0].checkValidity();
                    byte[] b=MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded());
                    StringBuilder h=new StringBuilder();
                    for(byte n:b)h.append(String.format(Locale.ROOT,"%02x",n&255));
                    if(!pin.equals(h.toString())) throw new IOException("电脑身份已改变，请重新配对");
                }catch(Exception e){throw new java.security.cert.CertificateException(e);}
            }
        };
        SSLContext tls=SSLContext.getInstance("TLS");
        tls.init(null,new TrustManager[]{trust},new SecureRandom());
        HttpsURLConnection c=(HttpsURLConnection)new URL(base+path).openConnection();
        c.setSSLSocketFactory(tls.getSocketFactory());
        c.setHostnameVerifier((host,session)->host.equals(session.getPeerHost()) && base.startsWith("https://"+host+":"));
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(4500);c.setReadTimeout(60000);
        if(!token.isEmpty())c.setRequestProperty("Authorization","Bearer "+token);
        return c;
    }
    JSONObject json(String path,JSONObject post) throws Exception {
        HttpsURLConnection c=open(path);
        try {
            if(post!=null){
                c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");
                try(OutputStream out=c.getOutputStream()){out.write(post.toString().getBytes(StandardCharsets.UTF_8));}
            }
            int status=c.getResponseCode();
            try(InputStream in=status<400?c.getInputStream():c.getErrorStream()){
                JSONObject obj=new JSONObject(Shelf.string(in,path.endsWith("/annotations")?16*1024*1024:512*1024));
                if(status==409 && obj.has("position"))return obj.put("conflict",true);
                if(status!=200)throw new IOException(obj.optString("error","同步失败 "+status));
                return obj;
            }
        }finally{c.disconnect();}
    }
}
