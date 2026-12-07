package org.easyread.tablet;

import android.net.Uri;
import org.json.*;
import java.io.File;

final class LibraryModel {
    static JSONObject load(Shelf shelf) throws Exception {
        JSONArray books=new JSONArray();
        for(String id:shelf.ids()){
            File dir=shelf.directory(id);
            if(dir==null)continue;
            String cached=shelf.prefs.getString("summary."+id,null);
            JSONObject b=new JSONObject();
            if(cached!=null)try{b=new JSONObject(cached);}catch(JSONException ignored){}
            if(!dir.getName().equals(b.optString("directory"))){
                JSONObject meta;
                try{meta=Shelf.object(new File(dir,"paper.json")).getJSONObject("meta");}
                catch(Exception missing){meta=new JSONObject();}
                boolean web="web".equals(meta.optString("source_type"))||new File(dir,"source.html").isFile();
                String url=meta.optString("url"),host=Uri.parse(url).getHost();
                JSONArray authors=meta.optJSONArray("authors");
                String author=authors==null?meta.optString("authors"):android.text.TextUtils.join("、",names(authors));
                b=new JSONObject().put("directory",dir.getName()).put("id",id)
                    .put("title",meta.optString("title_en",shelf.prefs.getString("title."+id,id)))
                    .put("zh",meta.optString("title_zh")).put("kind",web?"网页":"PDF")
                    .put("layout",web?"网页排版":"PDF 原页").put("host",host==null?"":host)
                    .put("author",author).put("downloaded",dir.lastModified());
                shelf.prefs.edit().putString("summary."+id,b.toString()).apply();
            }
            b.put("layout","网页".equals(b.optString("kind"))?"网页排版 ／ EasyRead 风格":"EasyRead 风格 ／ PDF 原页").put("download",Downloads.state(shelf,id));
            books.put(b.put("opened",shelf.prefs.getLong("opened."+id,0)));
        }
        return new JSONObject().put("books",books).put("sort",shelf.prefs.getString("librarySort","recent"));
    }
    private static java.util.List<String> names(JSONArray items){
        java.util.List<String> out=new java.util.ArrayList<>();
        for(int i=0;i<items.length();i++){JSONObject o=items.optJSONObject(i);out.add(o==null?items.optString(i):o.optString("name"));}
        return out;
    }
}
