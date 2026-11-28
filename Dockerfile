# Use official PHP 8.2 with Apache
FROM php:8.2-apache

# Install PDO MySQL extension
RUN docker-php-ext-install pdo pdo_mysql

# Enable Apache mod_rewrite
RUN a2enmod rewrite

# Set working directory
WORKDIR /var/www/html

# Copy all project files
COPY . .

# Set Apache to allow .htaccess overrides and allow www-data to write SQLite fallback DB
RUN echo '<Directory /var/www/html>\n\
    Options Indexes FollowSymLinks\n\
    AllowOverride All\n\
    Require all granted\n\
</Directory>' > /etc/apache2/conf-available/quickserve.conf \
    && a2enconf quickserve \
    && chown -R www-data:www-data /var/www/html

# Expose port 80 (Render injects $PORT at runtime)
EXPOSE 80

# Configure Apache to listen on $PORT (defaults to 80) and start in foreground
CMD ["sh", "-c", "PORT=${PORT:-80}; printf 'Listen %s\\n' \"$PORT\" > /etc/apache2/ports.conf && sed -ri \"s/<VirtualHost \\*:[0-9]+>/<VirtualHost *:$PORT>/\" /etc/apache2/sites-available/000-default.conf && exec apache2-foreground"]
