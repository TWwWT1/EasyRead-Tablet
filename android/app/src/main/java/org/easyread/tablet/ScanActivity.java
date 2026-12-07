package org.easyread.tablet;
import android.app.*;
import android.content.*;
import android.hardware.Camera;
import android.os.Bundle;
import android.view.*;
import android.widget.*;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;

@SuppressWarnings("deprecation")
public class ScanActivity extends Activity implements SurfaceHolder.Callback,Camera.PreviewCallback {
    Camera camera;boolean finished;
    public void onCreate(Bundle state){
        super.onCreate(state);
        LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);
        layout.setFitsSystemWindows(true);layout.setBackgroundColor(0xfff6f3ec);
        int unit=Math.round(getResources().getDisplayMetrics().density*8);
        LinearLayout line=new LinearLayout(this);line.setGravity(Gravity.CENTER_VERTICAL);
        line.setPadding(unit,0,unit,0);layout.addView(line);
        Button back=new Button(this,null,android.R.attr.borderlessButtonStyle);
        back.setText("返回");back.setTextColor(0xff2d6173);back.setOnClickListener(v->finish());line.addView(back);
        TextView hint=new TextView(this);hint.setText("扫描 Windows 上的 EasyRead 配对二维码");
        hint.setTextSize(16);hint.setTextColor(0xff23211d);line.addView(hint,new LinearLayout.LayoutParams(0,-2,1));
        SurfaceView view=new SurfaceView(this);layout.addView(view,new LinearLayout.LayoutParams(-1,0,1));
        setContentView(layout);view.getHolder().addCallback(this);
    }
    public void surfaceCreated(SurfaceHolder holder){
        try{camera=Camera.open();Camera.Parameters p=camera.getParameters();
            if(p.getSupportedFocusModes().contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE)){p.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE);camera.setParameters(p);}
            Camera.CameraInfo info=new Camera.CameraInfo();Camera.getCameraInfo(0,info);
            camera.setDisplayOrientation((info.orientation-90*getWindowManager().getDefaultDisplay().getRotation()+360)%360);
            camera.setPreviewDisplay(holder);camera.setPreviewCallback(this);camera.startPreview();
        }catch(Exception e){Toast.makeText(this,"无法使用相机，可以粘贴配对链接",Toast.LENGTH_LONG).show();finish();}
    }
    public void surfaceChanged(SurfaceHolder holder,int format,int width,int height){}
    public void surfaceDestroyed(SurfaceHolder holder){if(camera!=null){camera.setPreviewCallback(null);camera.release();camera=null;}}
    public void onPreviewFrame(byte[] data,Camera c){
        if(finished||data==null)return;
        Camera.Size size=c.getParameters().getPreviewSize();
        try{
            PlanarYUVLuminanceSource source=new PlanarYUVLuminanceSource(data,size.width,size.height,0,0,size.width,size.height,false);
            String s=new com.google.zxing.qrcode.QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(source))).getText();
            if(s.startsWith("easyread-tablet://pair?")){finished=true;setResult(RESULT_OK,new Intent().putExtra("pair",s));finish();}
        }catch(ReaderException ignored){}
    }
}
