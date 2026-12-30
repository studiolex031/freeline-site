<?php
$files=['01-fjordvals.mp3','02-morgondimma.mp3','03-stillt-vatten.mp3','04-kvallsljus.mp3','05-hemvag.mp3','fjordvals-omslag-webb.jpg','fjordvals-omslag-3000.jpg'];
$f=$_GET['f']??'';
if($f==='fjordvals-album.zip'){
  $tmp=tempnam(sys_get_temp_dir(),'fj');
  $zip=new ZipArchive(); $zip->open($tmp,ZipArchive::OVERWRITE);
  foreach($files as $name){$b=''; for($i=0;;$i++){$c=@file_get_contents(__DIR__.'/fjordvals-data/'.$name.'.b64.'.$i); if($c===false)break; $b.=$c;} if($b==='')$b=@file_get_contents(__DIR__.'/fjordvals-data/'.$name.'.b64'); if($b!==false && $b!=='')$zip->addFromString($name,base64_decode(trim($b)));}
  $zip->close();
  header('Content-Type: application/zip'); header('Content-Disposition: attachment; filename="fjordvals-album.zip"'); header('Content-Length: '.filesize($tmp));
  readfile($tmp); unlink($tmp); exit;
}
if(!in_array($f,$files,true)){http_response_code(404);exit;}
$b=''; for($i=0;;$i++){$c=@file_get_contents(__DIR__.'/fjordvals-data/'.$f.'.b64.'.$i); if($c===false)break; $b.=$c;} if($b==='')$b=@file_get_contents(__DIR__.'/fjordvals-data/'.$f.'.b64');
if($b===false || $b===''){http_response_code(404);exit;}
$data=base64_decode(trim($b),true);
header('Content-Type: '.(str_ends_with($f,'.jpg')?'image/jpeg':'audio/mpeg'));
header('Content-Length: '.strlen($data));
if(isset($_GET['dl']))header('Content-Disposition: attachment; filename="'.$f.'"');
echo $data;
