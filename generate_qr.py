import qrcode
import sys

def generate_qr(data, filename="system_qr.png"):
    # Create a QR code instance
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=10,
        border=4,
    )
    
    # Add data to the QR code
    qr.add_data(data)
    qr.make(fit=True)

    # Generate the image
    img = qr.make_image(fill_color="black", back_color="white")
    
    # Save the image
    img.save(filename)
    print(f"QR Code successfully generated and saved as {filename}!")
    print(f"Content: {data}")

if __name__ == "__main__":
    # By default, it points to a local network address or localhost
    # You can change this to your actual IP (e.g., http://192.168.1.x:5500)
    system_url = "http://localhost:5500" 
    
    output_filename = "quickserve_qr.png"
    generate_qr(system_url, output_filename)
